package gateway

import (
	"encoding/json"
	"io"
	"net/http"
)

// Token counts are not billable generations. Claude and OpenAI expose
// dedicated counters. Codex subscriptions have no equivalent endpoint.
func (p *preparedInference) writeCount(w http.ResponseWriter, n int) {
	field := "input_tokens"
	if p.client == geminiProtocol {
		field = "totalTokens"
	}
	writeJSON(w, 200, map[string]int{field: n})
}

func (p *preparedInference) estimateCount(w http.ResponseWriter) {
	size := 0
	for _, field := range []string{"instructions", "input", "tools"} {
		size += len(p.payload[field])
	}
	w.Header().Set("X-Vrouter-Token-Estimate", "true")
	p.writeCount(w, max(1, (size+3)/4))
}

func (p *preparedInference) deliverCount(w http.ResponseWriter, resp *http.Response) {
	defer resp.Body.Close()
	var count struct {
		Input *int `json:"input_tokens"`
	}
	if json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&count) != nil || count.Input == nil || *count.Input < 0 {
		clientError(w, 502, "Provider did not return a token count")
		return
	}
	p.writeCount(w, *count.Input)
}

// Generation-only parameters can make a provider reject an otherwise valid
// counting request, including the fields added during translation.
func (p *preparedInference) filterCountPayload(payload map[string]any) {
	if p.upstream == messagesProtocol {
		for _, key := range []string{"max_tokens", "temperature", "top_p", "top_k", "stop_sequences", "speed", "service_tier"} {
			delete(payload, key)
		}
		return
	}
	for key := range payload {
		switch key {
		case "model", "input", "instructions", "tools", "tool_choice", "parallel_tool_calls", "reasoning", "text":
		default:
			delete(payload, key)
		}
	}
}
