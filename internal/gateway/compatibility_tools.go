package gateway

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"strings"
)

type toolIdentity struct {
	name, namespace string
	custom          bool
}

func (id toolIdentity) providerName() string {
	if id.namespace == "" {
		return id.name
	}
	sum := sha256.Sum256([]byte(id.namespace + "\x00" + id.name))
	return "ns_" + hex.EncodeToString(sum[:8]) + "_" + truncateName(id.name)
}

func truncateName(name string) string {
	return name[:min(44, len(name))]
}

func (p *preparedInference) normalizeTools(body map[string]any, source wireProtocol) error {
	if source == responsesProtocol {
		if err := p.normalizeReplay(body); err != nil {
			return err
		}
	}
	normalizeFunctionChoice(body, source)
	tools, ok := body["tools"].([]any)
	if !ok {
		return nil
	}
	out := []any{}
	p.tools = map[string]toolIdentity{}
	for _, v := range tools {
		t := object(v)
		if t == nil {
			return unsupported("tool definition")
		}
		if source == responsesProtocol && t["type"] == "namespace" {
			var err error
			out, err = p.appendNamespace(out, t)
			if err != nil {
				return err
			}
			continue
		}
		f, err := p.normalizeTool(t, source)
		if err != nil {
			return err
		}
		if len(f) > 0 {
			out = append(out, f)
		}
	}
	body["tools"] = out
	if len(out) == 0 && body["tool_choice"] == "auto" {
		delete(body, "tool_choice")
	}
	return nil
}

func (p *preparedInference) normalizeTool(t map[string]any, source wireProtocol) (map[string]any, error) {
	kind := str(t["type"])
	switch source {
	case messagesProtocol, geminiProtocol:
		if t["defer_loading"] == true {
			p.ignore("tools.defer_loading")
		}
		if strings.HasPrefix(kind, "web_search_") || strings.HasPrefix(kind, "tool_search_") {
			p.ignore("tools.server_tool")
			return map[string]any{}, nil
		}
	case chatProtocol:
		p.drop(t, "tools.", "cache_control")
		if kind == "function" && t["function"] == nil && t["name"] != nil {
			delete(t, "type")
			return map[string]any{"type": "function", "function": t}, nil
		}
	case responsesProtocol:
		switch kind {
		case "web_search", "web_search_preview", "local_shell", "image_generation", "tool_search", "code_interpreter", "file_search", "computer_use_preview":
			p.ignore("tools." + kind)
			return map[string]any{}, nil
		default:
			return p.bridgeTool(t, "")
		}
	}
	return t, nil
}

func (p *preparedInference) bridgeTool(t map[string]any, ns string) (map[string]any, error) {
	id := toolIdentity{name: str(t["name"]), namespace: ns, custom: t["type"] == "custom"}
	if id.name == "" || (!id.custom && t["type"] != "function") {
		return nil, unsupported("tool definition")
	}
	name := id.providerName()
	if _, dup := p.tools[name]; dup {
		return nil, errors.New("Duplicate translated tool name")
	}
	p.tools[name] = id
	t["name"] = name
	p.drop(t, "tools.", "defer_loading")
	if id.custom {
		p.drop(t, "tools.", "format")
		t["type"] = "function"
		t["parameters"] = map[string]any{"type": "object", "properties": map[string]any{"input": map[string]any{"type": "string"}}, "required": []string{"input"}, "additionalProperties": false}
	}
	return t, nil
}

func (p *preparedInference) normalizeReplay(body map[string]any) error {
	for _, v := range list(body["input"]) {
		item := object(v)
		switch item["type"] {
		case "message":
			p.drop(item, "input.", "phase")
		case "custom_tool_call", "function_call":
			id := toolIdentity{name: str(item["name"]), namespace: str(item["namespace"])}
			item["name"] = id.providerName()
			delete(item, "namespace")
			if item["type"] == "custom_tool_call" {
				input, ok := item["input"].(string)
				if !ok {
					return unsupported("custom tool input")
				}
				args, _ := json.Marshal(map[string]string{"input": input})
				item["type"], item["arguments"] = "function_call", string(args)
				delete(item, "input")
			}
		case "custom_tool_call_output":
			item["type"] = "function_call_output"
		}
	}
	return nil
}

func (p *preparedInference) appendNamespace(out []any, t map[string]any) ([]any, error) {
	ns := str(t["name"])
	if ns == "" || list(t["tools"]) == nil {
		return nil, unsupported("tool namespace")
	}
	for _, sub := range list(t["tools"]) {
		f, err := p.bridgeTool(object(sub), ns)
		if err != nil {
			return nil, err
		}
		out = append(out, f)
	}
	return out, nil
}

// Some Chat clients use a flat Responses choice alongside flat definitions.
func normalizeFunctionChoice(body map[string]any, source wireProtocol) {
	c := object(body["tool_choice"])
	name := str(c["name"])
	if name == "" {
		return
	}
	if source == chatProtocol && c["type"] == "function" && c["function"] == nil {
		body["tool_choice"] = map[string]any{"type": "function", "function": map[string]any{"name": name}}
	}
	if source == responsesProtocol && (c["type"] == "function" || c["type"] == "custom") {
		id := toolIdentity{name: name, namespace: str(c["namespace"])}
		body["tool_choice"] = map[string]any{"type": "function", "name": id.providerName()}
	}
}
