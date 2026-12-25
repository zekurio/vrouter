package gateway

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"slices"
	"strings"
	"sync"
	"time"

	"vrouter/internal/jsontree"
)

// Response continuations replay the client's original wire items. Provider
// credentials and per-turn instructions never become part of the history.
type (
	responseScope struct{ key, provider, mode, model string }
	savedResponse struct {
		scope   responseScope
		id      string
		items   []byte
		expires time.Time
	}
)

type responseCache struct {
	mu      sync.Mutex
	entries []savedResponse
	bytes   int
}

const historyTTL = 30 * time.Minute

func (c *responseCache) trim(now time.Time, limit int) {
	for len(c.entries) > 0 && (len(c.entries) > limit || c.bytes > 64<<20 || !c.entries[0].expires.After(now)) {
		c.bytes -= len(c.entries[0].items)
		c.entries = slices.Delete(c.entries, 0, 1)
	}
}

func (c *responseCache) lookup(scope responseScope, id string) []byte {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.trim(time.Now(), 256)
	for _, entry := range slices.Backward(c.entries) {
		if entry.scope == scope && entry.id == id {
			return entry.items
		}
	}
	return nil
}

func (s *server) expireResponses(ctx context.Context) {
	ticker := time.NewTicker(time.Minute)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case now := <-ticker.C:
			s.responses.mu.Lock()
			s.responses.trim(now, 256)
			s.responses.mu.Unlock()
		}
	}
}

type responseTurn struct {
	scope         responseScope
	input         []byte
	shared, local *responseCache
}

func inputItems(v any) ([]any, error) {
	if text, ok := v.(string); ok {
		return []any{map[string]any{"role": "user", "content": text}}, nil
	}
	if items, ok := v.([]any); ok || v == nil {
		return items, nil
	}
	return nil, errors.New("input must be text or an array")
}

func (s *server) prepareTurn(r *http.Request, a *inferenceAttempt, p *preparedInference, body map[string]any) *inferenceError {
	local, _ := r.Context().Value(socketCacheKey{}).(*responseCache)
	turn := &responseTurn{scope: responseScope{key: a.principal.KeyID, provider: p.provider, mode: p.accounts[0].AuthMode, model: p.native}, local: local}
	if body["store"] != nil && body["store"] != true && body["store"] != false {
		return invalidRequest(errors.New("store must be a boolean"))
	}
	if body["store"] == true {
		turn.shared = &s.responses
	}
	if body["previous_response_id"] != nil {
		if err := turn.restore(&s.responses, body); err != nil {
			return &inferenceError{status: 400, code: "previous_response_not_found", message: err.Error()}
		}
	}
	if p.compact || turn.shared == nil && local == nil {
		return nil
	}
	items, err := inputItems(body["input"])
	if err != nil {
		return invalidRequest(err)
	}
	turn.input, err = jsontree.Marshal(items)
	if err != nil || len(turn.input) > inferenceRequestMax {
		return invalidRequest(errors.New("Response history exceeds 32 MiB"))
	}
	body["store"] = false
	if p.upstream == responsesProtocol {
		include := list(body["include"])
		if !slices.Contains(include, any("reasoning.encrypted_content")) {
			body["include"] = append(include, "reasoning.encrypted_content")
		}
	}
	p.history = turn
	return nil
}

func (t *responseTurn) restore(shared *responseCache, body map[string]any) error {
	id := str(body["previous_response_id"])
	var data []byte
	if t.local != nil {
		data = t.local.lookup(t.scope, id)
	}
	if data == nil {
		data = shared.lookup(t.scope, id)
	}
	if data == nil {
		return errors.New("Previous response not found for this key, model and billing mode. Resend the full input.")
	}
	saved, err := jsontree.DecodeAll(string(data))
	if err != nil {
		return err
	}
	items, err := inputItems(body["input"])
	if err != nil {
		return err
	}
	body["input"] = slices.Concat(list(saved), items)
	delete(body, "previous_response_id")
	return nil
}

func (t *responseTurn) save(result map[string]any) {
	id := str(result["id"])
	if id == "" || len(id) > 512 || result["status"] != "completed" || list(result["output"]) == nil {
		return
	}
	var input []json.RawMessage
	if json.Unmarshal(t.input, &input) != nil {
		return
	}
	for _, item := range list(result["output"]) {
		raw, err := jsontree.Marshal(item)
		if err != nil {
			return
		}
		input = append(input, raw)
	}
	data, err := json.Marshal(input)
	if err != nil || len(data) > inferenceRequestMax {
		return
	}
	// A copy, since id is part of the text of the whole event.
	entry := savedResponse{scope: t.scope, id: strings.Clone(id), items: data, expires: time.Now().Add(historyTTL)}
	if t.shared != nil {
		t.shared.add(entry, 256)
	}
	if t.local != nil {
		t.local.add(entry, 1)
	}
}

func (c *responseCache) add(entry savedResponse, limit int) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.bytes += len(entry.items)
	c.entries = append(c.entries, entry)
	c.trim(time.Now(), limit)
}

// Both the native scrubber and the translated emitter write whole events.
// Save a complete response before the client can send the next turn.
type historyWriter struct {
	http.ResponseWriter

	turn   *responseTurn
	stream bool
}

func (w *historyWriter) Unwrap() http.ResponseWriter { return w.ResponseWriter }
func (w *historyWriter) Write(data []byte) (int, error) {
	if w.stream {
		if !bytes.Contains(data, []byte("response.completed")) {
			return w.ResponseWriter.Write(data)
		}
		_ = responseEvents(data, func(event map[string]any) error {
			if event["type"] == "response.completed" {
				w.turn.save(object(event["response"]))
			}
			return nil
		})
	} else if result, err := decodeProtocolJSON(data); err == nil {
		w.turn.save(result)
	}
	return w.ResponseWriter.Write(data)
}

func responseEvents(data []byte, send func(map[string]any) error) error {
	var payload bytes.Buffer
	for len(data) > 0 {
		line, next, ok := nextSSELine(data, 0)
		if !ok {
			line, next = data, len(data)
		}
		data = data[next:]
		if value, found := bytes.CutPrefix(line, []byte("data:")); found {
			payload.Write(bytes.TrimSpace(value))
			payload.WriteByte('\n')
		}
		if len(line) > 0 && len(data) > 0 || payload.Len() == 0 {
			continue
		}
		raw := bytes.TrimSpace(payload.Bytes())
		payload.Reset()
		if bytes.Equal(raw, []byte("[DONE]")) {
			continue
		}
		event, err := decodeProtocolJSON(raw)
		if err != nil {
			return err
		}
		if err := send(event); err != nil {
			return err
		}
	}
	return nil
}
