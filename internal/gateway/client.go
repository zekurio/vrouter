package gateway

import (
	"errors"
	"net/http"
	"strings"
)

func inferenceCORS(w http.ResponseWriter, r *http.Request) bool {
	if r.Header.Get("Origin") == "" {
		return false
	}
	h := w.Header()
	h.Set("Access-Control-Allow-Origin", "*")
	h.Set("Access-Control-Expose-Headers", "Retry-After, X-Request-Id, X-Vrouter-Ignored-Parameters, X-Vrouter-Clamped-Parameters, X-Vrouter-Token-Estimate")
	if r.Method != http.MethodOptions {
		return false
	}
	h.Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
	h.Set("Access-Control-Allow-Headers", "Authorization, Content-Type, X-Api-Key, X-Goog-Api-Key, Anthropic-Version, Anthropic-Beta, *")
	h.Set("Access-Control-Max-Age", "600")
	w.WriteHeader(http.StatusNoContent)
	return true
}

func clientCredential(r *http.Request) (string, error) {
	values := append([]string(nil), r.Header.Values("X-Api-Key")...)
	for _, auth := range r.Header.Values("Authorization") {
		scheme, key, ok := strings.Cut(auth, " ")
		if !ok || !strings.EqualFold(scheme, "Bearer") {
			return "", errors.New("Invalid client API key")
		}
		values = append(values, key)
	}
	if strings.HasPrefix(r.URL.Path, "/v1beta/") {
		values = append(values, r.Header.Values("X-Goog-Api-Key")...)
		values = append(values, r.URL.Query()["key"]...)
	} else if r.URL.Query().Has("key") || r.Header.Get("X-Goog-Api-Key") != "" {
		return "", errors.New("Use a bearer token or X-Api-Key")
	}
	if len(values) == 0 || values[0] == "" {
		return "", errors.New("A valid vrouter client API key is required")
	}
	for _, key := range values[1:] {
		if !tokenEqual(key, values[0]) {
			return "", errors.New("Conflicting client credentials")
		}
	}
	return values[0], nil
}

func clientError(w http.ResponseWriter, status int, message string) {
	kind := "api_error"
	if status == 401 {
		kind = "authentication_error"
	} else if status == 404 {
		kind = "not_found_error"
	}
	writeJSON(w, status, map[string]any{"type": "error", "error": map[string]string{"type": kind, "code": kind, "message": message}})
}

func modelPath(path string) bool {
	return path == "/v1/models" || strings.HasPrefix(path, "/v1/models/") || path == "/v1beta/models" || strings.HasPrefix(path, "/v1beta/models/")
}

func (s *server) serveModels(w http.ResponseWriter, r *http.Request) {
	models, err := s.models(r.Context())
	if err != nil && len(models) == 0 {
		clientError(w, 502, "Provider catalogs unavailable")
		return
	}
	gemini := strings.HasPrefix(r.URL.Path, "/v1beta/")
	codex := r.URL.Query().Has("client_version")
	_, id, _ := strings.Cut(r.URL.Path, "/models/")
	rows := make([]any, 0, len(models))
	for i, m := range models {
		if id != "" && id != m.ID {
			continue
		}
		var row any
		switch {
		case gemini:
			row = geminiModel(m)
		case id == "" && codex:
			row = codexModel(m, i)
		default:
			row = listModel(m)
		}
		if id != "" {
			writeJSON(w, 200, row)
			return
		}
		rows = append(rows, row)
	}
	if id != "" {
		clientError(w, 404, "Model not found")
		return
	}
	if gemini || codex {
		writeJSON(w, 200, map[string]any{"models": rows})
		return
	}
	result := map[string]any{"object": "list", "data": rows, "has_more": false, "first_id": nil, "last_id": nil}
	if len(models) > 0 {
		result["first_id"], result["last_id"] = models[0].ID, models[len(models)-1].ID
	}
	writeJSON(w, 200, result)
}

func codexModel(m Model, priority int) map[string]any {
	levels := []any{}
	row := map[string]any{
		"slug": m.ID, "display_name": m.Name, "description": m.Description,
		"visibility": "list", "supported_in_api": true, "priority": priority,
		"base_instructions": "You are a coding assistant.", "shell_type": "shell_command",
		"supports_reasoning_summaries": m.ReasoningSupported, "support_verbosity": m.Provider == "codex",
		"truncation_policy":            map[string]any{"mode": "tokens", "limit": 10000},
		"experimental_supported_tools": []string{}, "prefer_websockets": false,
	}
	for _, level := range m.Reasoning {
		switch level {
		case "none", "minimal", "low", "medium", "high", "xhigh":
			levels = append(levels, map[string]string{"effort": level, "description": level + " reasoning effort"})
			if m.DefaultReasoning == level {
				row["default_reasoning_level"] = level
			}
		}
	}
	row["supported_reasoning_levels"] = levels
	if m.Context > 0 {
		row["context_window"] = m.Context
	}
	if len(m.Inputs) > 0 {
		row["input_modalities"] = m.Inputs
	}
	return row
}

func geminiModel(m Model) map[string]any {
	row := map[string]any{"name": "models/" + m.ID, "baseModelId": m.ID, "displayName": m.Name, "description": m.Description, "supportedGenerationMethods": []string{"generateContent", "streamGenerateContent", "countTokens"}}
	if m.Context > 0 {
		row["inputTokenLimit"] = m.Context
	}
	if m.MaxOutput > 0 {
		row["outputTokenLimit"] = m.MaxOutput
	}
	return row
}
