package gateway

import (
	"encoding/json"
	"errors"
	"maps"
	"slices"
	"strconv"
	"strings"
)

func modelEffort(model string) (string, string) {
	base, suffix, found := strings.Cut(model, "(")
	effort, ok := strings.CutSuffix(suffix, ")")
	if found && ok && base != "" && effort != "" && validRequestEffort(effort) {
		return base, effort
	}
	return model, ""
}

func applyEffort(body map[string]any, source wireProtocol, effort string) {
	if effort == "" {
		return
	}
	switch source {
	case chatProtocol:
		if body["reasoning_effort"] == nil {
			body["reasoning_effort"] = effort
		}
	case responsesProtocol:
		if body["reasoning"] == nil {
			body["reasoning"] = map[string]any{}
		}
		if opts := object(body["reasoning"]); opts != nil && opts["effort"] == nil {
			opts["effort"] = effort
		}
	case messagesProtocol, geminiProtocol:
		if body["thinking"] != nil || object(body["output_config"])["effort"] != nil {
			return
		}
		if effort == "none" {
			body["thinking"] = map[string]any{"type": "disabled"}
			return
		}
		body["thinking"] = map[string]any{"type": "adaptive"}
		if body["output_config"] == nil {
			body["output_config"] = map[string]any{}
		}
		if opts := object(body["output_config"]); opts != nil {
			opts["effort"] = effort
		}
	}
}

func (p *preparedInference) source() wireProtocol {
	if p.client == geminiProtocol {
		return messagesProtocol
	}
	return p.client
}

func (p *preparedInference) clampOutput(body map[string]any) error {
	field := "max_output_tokens"
	if p.upstream == messagesProtocol {
		field = "max_tokens"
	}
	if p.maxOutput <= 0 || body[field] == nil {
		return nil
	}
	if err := validateTokenLimit(field, body[field]); err != nil {
		return err
	}
	n, _ := protocolNumber(body[field])
	if n.Num().Int64() <= int64(p.maxOutput) {
		return nil
	}
	body[field] = json.Number(strconv.Itoa(p.maxOutput))
	p.clamped = field
	if budget, ok := protocolNumber(object(body["thinking"])["budget_tokens"]); ok && budget.Num().IsInt64() && budget.Num().Int64() >= int64(p.maxOutput) {
		return errors.New("Thinking budget must be below the model output limit")
	}
	return nil
}

// Only expose parameter names in headers. Untrusted extension keys may contain
// delimiters, newlines or arbitrarily long values.
func (p *preparedInference) ignore(name string) {
	if len(name) > 80 || name == "" || strings.Trim(name, "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789._-") != "" {
		name = "other"
	}
	if len(p.ignoredParameters) < 48 && !slices.Contains(p.ignoredParameters, name) {
		p.ignoredParameters = append(p.ignoredParameters, name)
	}
}

func (p *preparedInference) drop(body map[string]any, prefix string, fields ...string) {
	for _, key := range fields {
		if body[key] != nil {
			p.ignore(prefix + key)
			delete(body, key)
		}
	}
}

func (p *preparedInference) adaptRequest(body map[string]any) (map[string]any, error) {
	source := p.source()
	format, err := takeFormat(body, source)
	if err != nil {
		return nil, err
	}
	if err := p.normalizeOptions(body, source); err != nil {
		return nil, err
	}
	if err := p.normalizeTools(body, source); err != nil {
		return nil, err
	}
	out, err := adaptInferenceRequest(body, source, p.upstream)
	if err != nil {
		return nil, err
	}
	if len(format) > 0 {
		p.putFormat(out, format)
	}
	return out, nil
}

func (p *preparedInference) normalizeOptions(body map[string]any, source wireProtocol) error {
	if source == chatProtocol {
		if err := p.normalizeChat(body); err != nil {
			return err
		}
	}
	if err := p.dropExtensions(body, source); err != nil {
		return err
	}
	if source != messagesProtocol {
		p.drop(body, "", "metadata")
	} else if object(body["metadata"])["user_id"] != nil {
		p.ignore("metadata.user_id")
	}
	if p.upstream == messagesProtocol && body["prompt_cache_key"] != nil {
		p.ignore("prompt_cache_key")
	}
	if p.upstream == responsesProtocol {
		if body["stop"] != nil {
			p.ignore("stop")
		}
		if body["stop_sequences"] != nil {
			p.ignore("stop_sequences")
		}
		if object(body["thinking"])["type"] == "disabled" && object(body["output_config"])["effort"] != nil {
			p.ignore("output_config.effort")
		}
	}
	if source == responsesProtocol {
		p.normalizeResponseOptions(body)
	}
	return nil
}

func (p *preparedInference) normalizeResponseOptions(body map[string]any) {
	p.drop(body, "", "truncation")
	p.drop(object(body["text"]), "text.", "verbosity")
	p.drop(object(body["reasoning"]), "reasoning.", "summary")
	if a := list(body["include"]); len(a) > 0 && !slices.Equal(a, []any{"reasoning.encrypted_content"}) {
		p.drop(body, "", "include")
	}
}

func (p *preparedInference) normalizeChat(body map[string]any) error {
	if body["reasoning_effort"] == nil {
		if effort := object(body["reasoning"])["effort"]; effort != nil {
			body["reasoning_effort"] = effort
			delete(body, "reasoning")
		}
		if body["thinking"] != nil {
			effort, err := parseClaudeThinking(body["thinking"], body["max_tokens"])
			if err != nil {
				return err
			}
			body["reasoning_effort"] = effort
			delete(body, "thinking")
		}
	}
	if body["max_completion_tokens"] != nil && body["max_tokens"] != nil {
		p.ignore("max_tokens")
	}
	p.drop(body, "", "frequency_penalty", "presence_penalty", "verbosity", "logprobs", "top_logprobs")
	p.drop(object(body["stream_options"]), "stream_options.", "include_obfuscation")
	for _, v := range list(body["messages"]) {
		m := object(v)
		p.drop(m, "messages.", "name", "cache_control")
		for _, part := range list(m["content"]) {
			p.drop(object(part), "messages.content.", "cache_control")
		}
		for _, call := range list(m["tool_calls"]) {
			p.drop(object(call), "tool_calls.", "index")
		}
	}
	if functions, ok := body["functions"].([]any); ok && body["tools"] == nil {
		for i, f := range functions {
			functions[i] = map[string]any{"type": "function", "function": f}
		}
		body["tools"] = functions
		delete(body, "functions")
		if c := body["function_call"]; c != nil {
			if object(c) != nil {
				c = map[string]any{"type": "function", "function": c}
			}
			body["tool_choice"] = c
			delete(body, "function_call")
		}
	}
	return nil
}

// Convert all three structured output dialects to a Responses text format.
func takeFormat(body map[string]any, source wireProtocol) (map[string]any, error) {
	parent, key := body, "response_format"
	if source == messagesProtocol {
		parent, key = object(body["output_config"]), "format"
	}
	if source == responsesProtocol {
		parent, key = object(body["text"]), "format"
	}
	if parent[key] == nil {
		return map[string]any{}, nil
	}
	f := object(parent[key])
	delete(parent, key)
	switch f["type"] {
	case "text":
		return map[string]any{}, nil
	case "json_object":
		return f, nil
	case "json_schema":
		if source == chatProtocol {
			f = object(f["json_schema"])
		}
		if object(f["schema"]) == nil {
			return nil, errors.New("JSON output requires a schema")
		}
		f["type"] = "json_schema"
		if f["name"] == nil {
			f["name"] = "response"
		}
		return f, nil
	default:
		return nil, unsupported("output format")
	}
}

func (p *preparedInference) putFormat(body, f map[string]any) {
	if p.upstream == responsesProtocol {
		body["text"] = map[string]any{"format": f}
		return
	}
	if f["type"] == "json_object" {
		p.requestJSONObject(body, "response_format")
		return
	}
	config := object(body["output_config"])
	if config == nil {
		config = map[string]any{}
		body["output_config"] = config
	}
	schema := object(f["schema"])
	closeSchemaObjects(schema)
	config["format"] = map[string]any{"type": "json_schema", "schema": schema}
}

// Anthropic structured output requires a closed set of properties. An
// arbitrary JSON object can only be requested in the instructions.
func (p *preparedInference) requestJSONObject(body map[string]any, field string) {
	p.ignore(field)
	body["system"] = append(list(body["system"]), map[string]any{"type": "text", "text": "Return a single valid JSON object without surrounding prose or Markdown."})
}

func closeSchemaObjects(schema map[string]any) {
	if schema["type"] == "object" && schema["additionalProperties"] == nil {
		schema["additionalProperties"] = false
	}
	for _, field := range []string{"properties", "$defs", "definitions"} {
		for _, v := range object(schema[field]) {
			closeSchemaObjects(object(v))
		}
	}
	for _, field := range []string{"anyOf", "oneOf", "allOf"} {
		for _, v := range list(schema[field]) {
			closeSchemaObjects(object(v))
		}
	}
	if item := object(schema["items"]); item != nil {
		closeSchemaObjects(item)
	}
}

func (p *preparedInference) dropExtensions(body map[string]any, source wireProtocol) error {
	// Preserve the strict parser for content, billing controls and operations
	// which would otherwise silently lose history or change execution.
	allowed := strings.Fields(protocolRequestFields(source))
	for _, key := range slices.Sorted(maps.Keys(body)) {
		if body[key] == nil || slices.Contains(allowed, key) {
			continue
		}
		switch key {
		case "previous_response_id", "conversation", "input", "messages", "system", "instructions", "speed", "background", "container", "safetySettings":
			return unsupported(key)
		default:
			p.drop(body, "", key)
		}
	}
	return nil
}
