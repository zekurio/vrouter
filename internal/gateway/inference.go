package gateway

import (
	"crypto/sha256"
	"encoding/binary"
	"net/http"
	"strings"
	"time"
)

// serveInference is the /v1 entry point. Every request needs a client key.
func (s *server) serveInference(w http.ResponseWriter, r *http.Request) {
	if inferenceCORS(w, r) {
		return
	}
	principal, ok := s.authorizeInference(w, r)
	if !ok {
		return
	}
	if r.Method == http.MethodGet && r.URL.Path == "/v1/responses" && strings.EqualFold(r.Header.Get("Upgrade"), "websocket") {
		s.responsesSocket(w, r)
		return
	}
	s.serveInferenceAuthorized(w, r, principal)
}

// authorizeInference validates the client credential. Keys never authorize
// management requests; management routes have their own authentication.
func (s *server) authorizeInference(w http.ResponseWriter, r *http.Request) (inferenceKey, bool) {
	key, err := clientCredential(r)
	if err != nil {
		clientError(w, 401, err.Error())
		return inferenceKey{}, false
	}
	if record, ok := s.keyByHash(key); ok {
		if record.expired(time.Now()) {
			clientError(w, 401, keyExpiredMessage)
			return inferenceKey{}, false
		}
		return inferenceKey{KeyID: record.ID, KeyName: record.Name}, true
	}
	if !s.hasAnyKeys() {
		clientError(w, 503, "Create a vrouter API key to enable client requests")
		return inferenceKey{}, false
	}
	clientError(w, 401, "A valid vrouter client API key is required")
	return inferenceKey{}, false
}

// serveInferenceAuthorized selects the model and checks its provider quota.
// Each supported POST settles usage aggregates, including failed requests.
func (s *server) serveInferenceAuthorized(w http.ResponseWriter, r *http.Request, principal inferenceKey) {
	if r.Method != http.MethodPost || inferenceProtocol(r.URL.Path) == "" && imageOperation(r.URL.Path) == "" {
		s.inference(w, r)
		return
	}
	prepare, forward := s.prepareInference, s.forwardInference
	if imageOperation(r.URL.Path) != "" {
		prepare, forward = s.prepareImages, s.forwardImages
	}
	recorder := &attemptWriter{ResponseWriter: w}
	attempt := &inferenceAttempt{principal: principal, startedAt: time.Now().UTC()}
	id, err := secureID()
	if err != nil {
		clientError(w, 503, "Usage accounting is unavailable")
		return
	}
	attempt.id = id
	pending := telemetryRecord{ID: id, KeyID: principal.KeyID, KeyName: principal.KeyName, StartedAt: attempt.startedAt}
	if err := s.store.data.usage.begin(r.Context(), pending); err != nil {
		clientError(w, 503, "Usage accounting is unavailable. Try again shortly.")
		return
	}
	prepared, refused := prepare(recorder, r, attempt)
	if refused != nil {
		if refused.clientGone {
			attempt.cutShort(reasonClientClosed)
		}
		s.refuseAttempt(r, attempt, recorder, refused.status, refused.body())
		return
	}
	if len(prepared.ignoredParameters) > 0 {
		w.Header().Set("X-Vrouter-Ignored-Parameters", strings.Join(prepared.ignoredParameters, ", "))
	}
	principal.Provider = prepared.provider
	attempt.principal = principal
	if err := s.store.data.usage.identify(r.Context(), id, boundedField(attempt.model), prepared.provider); err != nil {
		s.refuseAttempt(r, attempt, recorder, 503, map[string]string{"error": "Usage accounting is unavailable. Try again shortly."})
		return
	}
	if allowed, status, message := s.reserve(principal); !allowed {
		attempt.outcome = outcomeError
		s.refuseAttempt(r, attempt, recorder, status, map[string]string{"error": message})
		return
	}
	forward(recorder, r, attempt, prepared)
	s.finishAttempt(attempt, recorder)
}

// refuseAttempt answers a request vrouter will not forward. A client that
// already left cut the request short; nothing failed.
func (s *server) refuseAttempt(r *http.Request, attempt *inferenceAttempt, recorder *attemptWriter, status int, body any) {
	if r.Context().Err() != nil {
		attempt.cutShort(reasonClientClosed)
	}
	writeJSON(recorder, status, body)
	s.finishAttempt(attempt, recorder)
}

// finishAttempt persists aggregate usage and finishes the pending request.
// Unknown usage is never reported as known zero.
func (s *server) finishAttempt(attempt *inferenceAttempt, recorder *attemptWriter) {
	attempt.usage.complete()
	status := recorder.status
	if status == 0 {
		status = 200
	}
	attempt.durationMs = max(time.Since(attempt.startedAt).Milliseconds(), 0)
	outcome := attempt.outcome
	if outcome == "" {
		if status >= 200 && status < 300 {
			outcome = outcomeSuccess
		} else {
			outcome = outcomeError
		}
	}
	if attempt.usage.terminalFailure && outcome == outcomeSuccess {
		outcome = outcomeError
	}
	if attempt.usage.providerIncomplete && outcome == outcomeSuccess {
		outcome = outcomeIncomplete
	}
	totals := attempt.usage.totals()
	// Only a forwarded provider success can have consumed tokens.
	dispatched := attempt.provider != ""
	forwarded := dispatched && status >= 200 && status < 300
	trusted := attempt.usageTrusted()
	// usageKnown means trustworthy final counts. Counts observed without a
	// trustworthy final report are marked partial instead of pretending to be
	// complete or silently dropping what was seen.
	usageKnown := totals.Known && trusted
	usagePartial := totals.Known && !trusted
	usageAccepted := forwarded && usageKnown
	record := telemetryRecord{
		ID:               attempt.id,
		StartedAt:        attempt.startedAt,
		KeyID:            attempt.principal.KeyID,
		KeyName:          boundedField(attempt.principal.KeyName),
		Model:            boundedField(attempt.model),
		NativeModel:      boundedField(attempt.native),
		Provider:         boundedField(attempt.provider),
		AccountID:        boundedField(attempt.account.ID),
		AccountName:      telemetryAccountName(attempt.account),
		Status:           status,
		DurationMs:       attempt.durationMs,
		FirstOutputMs:    attempt.firstOutputMs(),
		InputTokens:      totals.Input,
		OutputTokens:     totals.Output,
		CachedTokens:     totals.Cached,
		CacheWriteTokens: totals.CacheWrite,
		TotalTokens:      totals.Total,
		UsageKnown:       usageKnown,
		UsagePartial:     usagePartial,
		Speed:            attempt.billedSpeed(forwarded),
		Stream:           attempt.stream,
		Outcome:          outcome,
		Reason:           attempt.cutReason(outcome),
		Failure:          attempt.failureSummary(outcome, recorder.errorBody),
	}
	s.settle(record, usageAccepted)
}

// inference answers every /v1 request that is not a supported POST.
func (s *server) inference(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodGet && modelPath(r.URL.Path) {
		s.serveModels(w, r)
		return
	}
	if inferenceProtocol(r.URL.Path) == "" && imageOperation(r.URL.Path) == "" {
		clientError(w, 404, "Unknown inference endpoint")
		return
	}
	w.Header().Set("Allow", "POST")
	writeJSON(w, 405, map[string]string{"error": "Use POST for inference"})
}

func (s *server) forwardInference(w http.ResponseWriter, r *http.Request, attempt *inferenceAttempt, prepared *preparedInference) {
	native, pool := prepared.native, prepared.accounts
	if prepared.count && pool[0].AuthMode == "codex" {
		prepared.estimateCount(w)
		return
	}
	// Claude fast mode uses paid credits and separate rate limits. Regular
	// subscription windows cannot admit it, block it, or justify a usage reset.
	// Token counting also bypasses quota and never redeems a reset.
	skipQuota := prepared.count || prepared.provider == "claude" && prepared.fast
	candidates := pool
	if !skipQuota {
		candidates = s.usableAccounts(r.Context(), pool, native)
	}
	resetTried := skipQuota
	if len(candidates) == 0 {
		resetTried = true
		candidates = s.resetExhaustedPool(r.Context(), pool, native)
		if len(candidates) == 0 {
			if r.Context().Err() != nil {
				attempt.cutShort(reasonClientClosed)
				return
			}
			w.Header().Set("Retry-After", "60")
			writeJSON(w, 429, map[string]string{"error": "Account usage limits reached; no usable reset was confirmed. Usage will be checked again automatically."})
			return
		}
	}
	for len(candidates) > 0 {
		candidates = s.forwardRotation(w, r, attempt, prepared, candidates, &resetTried)
	}
}

// forwardRotation tries each candidate once, starting at the next rotation
// slot, with accounts that just failed last. It returns the accounts a usage reset recovered when the
// request should be retried with them; otherwise the response has been
// written.
func (s *server) forwardRotation(w http.ResponseWriter, r *http.Request, attempt *inferenceAttempt, prepared *preparedInference, candidates []storedAccount, resetTried *bool) []storedAccount {
	client := s.streamClient
	if !prepared.upstreamStream {
		client = s.slowClient
	}
	return s.tryAccounts(w, r, attempt, s.orderedAccounts(candidates, prepared), forwardPlan{
		client:  client,
		request: func(a storedAccount) (*http.Request, error) { return forwardRequest(r, prepared, a) },
		invalid: "Invalid inference request",
		deliver: func(resp *http.Response, a storedAccount) {
			if prepared.count {
				prepared.deliverCount(w, resp)
				return
			}
			attempt.usage.begin(prepared.upstreamStream)
			s.deliverInference(w, r, resp, attempt, prepared, a)
		},
		keep: func(resp *http.Response, a storedAccount) *forwardError { return providerFailure(resp, prepared, a) },
		fail: func(resp *http.Response, a storedAccount) []storedAccount {
			return s.forwardFailure(w, r, resp, prepared, a, resetTried)
		},
	})
}

// forwardRequest builds the provider request for one account.
func forwardRequest(r *http.Request, prepared *preparedInference, a storedAccount) (*http.Request, error) {
	channel := prepared.provider
	target := prepared.target(a)
	req, aliases, err := providerInferenceRequest(r.Context(), target, prepared.payload, a, prepared.claudeSessionID)
	if err != nil {
		return nil, err
	}
	prepared.claudeToolNames = aliases
	if channel == "claude" && a.AuthMode == "oauth" {
		forwardClaudeNativeHeaders(req, r, prepared.payload)
	}
	if prepared.upstreamStream {
		req.Header.Set("Accept", "text/event-stream")
	}
	// Header allowlist prevents downstream credentials, cookies and arbitrary
	// routing headers from reaching provider services.
	if channel == "claude" && r.Header.Get("Anthropic-Beta") != "" {
		for beta := range strings.SplitSeq(r.Header.Get("Anthropic-Beta"), ",") {
			if beta = strings.TrimSpace(beta); beta != "" {
				addAnthropicBeta(req, beta)
			}
		}
	}
	if channel == "claude" && prepared.fast {
		addAnthropicBeta(req, claudeFastBeta)
	}
	// Without this header ChatGPT sends each turn to any machine, and the
	// prompt cache misses.
	if prepared.session != "" {
		req.Header.Set("Session-Id", prepared.session)
	}
	return req, nil
}

// providerFailure reads a failed provider response into the error relayed to
// the client, and closes its body.
func providerFailure(resp *http.Response, prepared *preparedInference, a storedAccount) *forwardError {
	body := readProviderError(resp, a)
	if prepared.fast {
		explainFastModeError(body, prepared.provider, resp.StatusCode)
	}
	_ = resp.Body.Close()
	status := resp.StatusCode
	if status >= 300 && status < 400 {
		status = 502
	}
	return &forwardError{status: status, body: body, retryAfter: resp.Header.Get("Retry-After")}
}

// forwardFailure relays a provider error. A 429 from a subscription account
// first tries one usage reset, and returns the recovered accounts to retry.
func (s *server) forwardFailure(w http.ResponseWriter, r *http.Request, resp *http.Response, prepared *preparedInference, a storedAccount, resetTried *bool) []storedAccount {
	failure := providerFailure(resp, prepared, a)
	if resp.StatusCode == http.StatusTooManyRequests && !*resetTried && nativeUsage(a) {
		*resetTried = true
		if candidates := s.resetExhaustedPool(r.Context(), prepared.accounts, prepared.native); len(candidates) > 0 {
			return candidates
		}
	}
	failure.write(w)
	return nil
}

func (s *server) orderedAccounts(pool []storedAccount, p *preparedInference) []storedAccount {
	if !s.cfg.StickySessions {
		return rotateAccounts(pool, s.sequence.Add(1)-1)
	}
	sum := sha256.Sum256([]byte(p.affinity))
	return rotateAccounts(pool, binary.BigEndian.Uint64(sum[:8]))
}

func (p *preparedInference) target(a storedAccount) string {
	channel := p.provider
	target := "https://api.openai.com/v1/responses"
	if channel == "claude" {
		target = "https://api.anthropic.com/v1/messages"
	} else if a.AuthMode == "codex" {
		target = "https://chatgpt.com/backend-api/codex/responses"
	}
	if p.compact {
		target += "/compact"
	}
	if p.count {
		if channel == "claude" {
			target += "/count_tokens"
		} else {
			target += "/input_tokens"
		}
	}
	return target
}
