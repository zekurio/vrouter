package gateway

import (
	"encoding/base64"
	"encoding/json"
	"errors"
	"strconv"
	"strings"
)

const geminiProtocol wireProtocol = "gemini"

func geminiPath(path string) (string, string) {
	rest, ok := strings.CutPrefix(path, "/v1beta/models/")
	if !ok {
		return "", ""
	}
	i := strings.LastIndexByte(rest, ':')
	if i > 0 {
		switch op := rest[i+1:]; op {
		case "generateContent", "streamGenerateContent", "countTokens":
			return rest[:i], op
		}
	}
	return "", ""
}

// Gemini and Messages both represent a turn as an ordered list of parts.
// Reuse the Messages adapter for Responses providers.
func (p *preparedInference) geminiRequest(body map[string]any) (map[string]any, error) {
	if p.count && body["generateContentRequest"] != nil {
		body = object(body["generateContentRequest"])
	}
	if body["cachedContent"] != nil || len(list(body["safetySettings"])) > 0 {
		return nil, unsupported("Gemini cached content or safety settings")
	}
	out := map[string]any{"model": p.native, "stream": p.stream}
	conv := geminiConversation{pending: map[string][]string{}}
	if sys := body["systemInstruction"]; sys != nil {
		blocks, err := conv.parts(object(sys))
		if err != nil {
			return nil, err
		}
		out["system"] = blocks
	}
	messages := []any{}
	for _, v := range list(body["contents"]) {
		content := object(v)
		role := "user"
		if content["role"] == "model" {
			role = "assistant"
		} else if content["role"] != nil && content["role"] != "user" {
			return nil, unsupported("Gemini role")
		}
		blocks, err := conv.parts(content)
		if err != nil {
			return nil, err
		}
		messages = append(messages, map[string]any{"role": role, "content": blocks})
	}
	if len(messages) == 0 {
		return nil, errors.New("contents must contain at least one message")
	}
	out["messages"] = messages
	if err := p.geminiTools(body, out); err != nil {
		return nil, err
	}
	if err := p.geminiConfig(object(body["generationConfig"]), out); err != nil {
		return nil, err
	}
	return out, nil
}

type geminiConversation struct {
	pending map[string][]string
	next    int
}

func (c *geminiConversation) parts(content map[string]any) ([]any, error) {
	var blocks []any
	for _, v := range list(content["parts"]) {
		part := object(v)
		block, err := c.block(part)
		if err != nil {
			return nil, err
		}
		blocks = append(blocks, block)
	}
	if len(blocks) == 0 {
		return nil, errors.New("Gemini content requires parts")
	}
	return blocks, nil
}

func (c *geminiConversation) block(part map[string]any) (map[string]any, error) {
	switch {
	case part["thought"] == true:
		signature, err := base64.StdEncoding.DecodeString(str(part["thoughtSignature"]))
		if err != nil {
			return nil, errors.New("Invalid Gemini thought signature")
		}
		return map[string]any{"type": "thinking", "thinking": part["text"], "signature": string(signature)}, nil
	case part["text"] != nil:
		if _, ok := part["text"].(string); !ok {
			return nil, unsupported("Gemini text")
		}
		return map[string]any{"type": "text", "text": part["text"]}, nil
	case part["inlineData"] != nil:
		img := object(part["inlineData"])
		if !strings.HasPrefix(str(img["mimeType"]), "image/") || str(img["data"]) == "" {
			return nil, unsupported("Gemini inline data")
		}
		return map[string]any{"type": "image", "source": map[string]any{"type": "base64", "media_type": img["mimeType"], "data": img["data"]}}, nil
	case part["functionCall"] != nil:
		call := object(part["functionCall"])
		name, id := str(call["name"]), str(call["id"])
		c.next++
		if id == "" {
			id = "call_" + strconv.Itoa(c.next)
		}
		c.pending[name] = append(c.pending[name], id)
		args := call["args"]
		if args == nil {
			args = map[string]any{}
		}
		return map[string]any{"type": "tool_use", "id": id, "name": name, "input": args}, nil
	case part["functionResponse"] != nil:
		return c.result(object(part["functionResponse"]))
	default:
		return nil, unsupported("Gemini part")
	}
}

func (c *geminiConversation) result(result map[string]any) (map[string]any, error) {
	name, id := str(result["name"]), str(result["id"])
	queue := c.pending[name]
	for i, call := range queue {
		if id == "" || id == call {
			id = call
			c.pending[name] = append(queue[:i], queue[i+1:]...)
			break
		}
	}
	if id == "" {
		return nil, errors.New("Function response has no matching call")
	}
	data, err := json.Marshal(result["response"])
	if err != nil {
		return nil, err
	}
	return map[string]any{"type": "tool_result", "tool_use_id": id, "content": string(data), "is_error": object(result["response"])["error"] != nil}, nil
}

func (p *preparedInference) geminiTools(body, out map[string]any) error {
	config := object(object(body["toolConfig"])["functionCallingConfig"])
	allowed := map[string]bool{}
	for _, v := range list(config["allowedFunctionNames"]) {
		allowed[str(v)] = true
	}
	var tools []any
	for _, v := range list(body["tools"]) {
		group := object(v)
		if group["functionDeclarations"] == nil {
			p.ignore("tools.builtin")
			continue
		}
		for _, decl := range list(group["functionDeclarations"]) {
			t := object(decl)
			if len(allowed) > 0 && !allowed[str(t["name"])] {
				continue
			}
			schema := t["parametersJsonSchema"]
			if schema == nil {
				schema = t["parameters"]
				normalizeGeminiSchema(object(schema))
			}
			if schema == nil {
				schema = map[string]any{"type": "object", "properties": map[string]any{}}
			}
			tools = append(tools, map[string]any{"name": t["name"], "description": str(t["description"]), "input_schema": schema})
		}
	}
	if len(tools) > 0 {
		out["tools"] = tools
	}
	switch config["mode"] {
	case "ANY":
		if len(tools) == 0 {
			return errors.New("Function calling requires an available function")
		}
		out["tool_choice"] = map[string]any{"type": "any"}
	case "NONE":
		out["tool_choice"] = map[string]any{"type": "none"}
	}
	return nil
}

func normalizeGeminiSchema(schema map[string]any) {
	if typ := str(schema["type"]); typ != "" {
		schema["type"] = strings.ToLower(typ)
	}
	delete(schema, "propertyOrdering")
	for _, property := range object(schema["properties"]) {
		normalizeGeminiSchema(object(property))
	}
	for _, child := range list(schema["anyOf"]) {
		normalizeGeminiSchema(object(child))
	}
	if item := object(schema["items"]); item != nil {
		normalizeGeminiSchema(item)
	}
}

func (p *preparedInference) geminiConfig(cfg, out map[string]any) error {
	if n := cfg["candidateCount"]; n != nil && !defaultProtocolNumber(n, 1) {
		return unsupported("multiple Gemini candidates")
	}
	for _, m := range list(cfg["responseModalities"]) {
		if m != "TEXT" {
			return unsupported("Gemini output modality")
		}
	}
	for field, key := range map[string]string{"maxOutputTokens": "max_tokens", "temperature": "temperature", "topP": "top_p", "stopSequences": "stop_sequences", "topK": "top_k"} {
		if cfg[field] != nil {
			out[key] = cfg[field]
		}
	}
	if !p.count && out["max_tokens"] == nil {
		out["max_tokens"] = json.Number("4096")
	}
	if cfg["responseMimeType"] == "application/json" || cfg["responseSchema"] != nil || cfg["responseJsonSchema"] != nil {
		p.geminiFormat(cfg, out)
	}
	return geminiThinking(object(cfg["thinkingConfig"]), out)
}

func geminiThinking(thinking, out map[string]any) error {
	effort := strings.ToLower(str(thinking["thinkingLevel"]))
	if budget, ok := protocolNumber(thinking["thinkingBudget"]); ok && budget.Num().IsInt64() {
		effort = thinkingBudgetEffort(budget.Num().Int64())
		if budget.Sign() == 0 {
			effort = "none"
		} else if budget.Sign() < 0 {
			effort = "high"
		}
	}
	if !validRequestEffort(effort) {
		return unsupported("Gemini thinking level")
	}
	applyEffort(out, messagesProtocol, effort)
	return nil
}

func geminiPart(b *replyBlock, text string) map[string]any {
	switch b.kind {
	case "tool":
		return map[string]any{"functionCall": map[string]any{"id": b.callID, "name": b.name, "args": objectFromJSON(text)}}
	case "reasoning":
		return map[string]any{"thought": true, "text": text, "thoughtSignature": base64.StdEncoding.EncodeToString([]byte(b.opaque))}
	default:
		return map[string]any{"text": text}
	}
}

func (r *protocolReply) gemini(parts []any, done bool) map[string]any {
	if r.errorBody != nil {
		return map[string]any{"error": r.errorBody}
	}
	candidate := map[string]any{"index": 0, "content": map[string]any{"role": "model", "parts": parts}}
	result := map[string]any{"responseId": r.id, "modelVersion": r.model, "candidates": []any{candidate}}
	if done {
		candidate["finishReason"] = "STOP"
		if r.status == "incomplete" {
			candidate["finishReason"] = "MAX_TOKENS"
		}
		result["usageMetadata"] = r.wireUsage(geminiProtocol)
	}
	return result
}

func (p *preparedInference) geminiFormat(cfg, out map[string]any) {
	schema := cfg["responseJsonSchema"]
	if schema == nil {
		schema = cfg["responseSchema"]
		normalizeGeminiSchema(object(schema))
	}
	if schema == nil {
		p.requestJSONObject(out, "generationConfig.responseMimeType")
		return
	}
	if p.upstream == messagesProtocol {
		closeSchemaObjects(object(schema))
	}
	out["output_config"] = map[string]any{"format": map[string]any{"type": "json_schema", "schema": schema}}
}
