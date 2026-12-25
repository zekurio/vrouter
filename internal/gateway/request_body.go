package gateway

import (
	"errors"
	"net/http"
	"strings"
	"unicode/utf8"

	"vrouter/internal/jsontree"
)

const (
	// lazyMemberMin is the size from which a history member is worth keeping
	// as text.
	lazyMemberMin = 1 << 10
	// requestGrowth is room for the fields vrouter adds to a request.
	requestGrowth = 512
)

// historyMembers are the parts of a request that grow with a conversation.
// They make up nearly all of an agent's request.
var historyMembers = [...]string{"messages", "input", "tools"} //nolint:gochecknoglobals // fixed list

func historyMember(key string) bool {
	for _, name := range historyMembers {
		if key == name {
			return true
		}
	}
	return false
}

// decodeRequest decodes a request body. Long history members are checked but
// stay jsontree.Raw until decodeHistory, since a request in the provider's own
// protocol forwards them as they are.
func decodeRequest(body string) (map[string]any, bool) {
	payload := map[string]any{}
	valid := true
	end, lone := jsontree.MembersLone(body, func(key, value string) {
		if strings.IndexByte(key, '\\') >= 0 || !utf8.ValidString(key) {
			decoded, err := jsontree.DecodeAll(`"` + key + `"`)
			valid = valid && err == nil
			key = str(decoded)
		}
		if historyMember(key) && len(value) >= lazyMemberMin && value[0] == '[' {
			payload[key] = jsontree.Raw(value)
			return
		}
		decoded, err := jsontree.DecodeAll(value)
		valid = valid && err == nil
		payload[key] = decoded
	})
	if end < 0 || !valid || strings.Trim(body[end:], " \t\r\n") != "" {
		return payload, false
	}
	// A provider refuses half of a surrogate pair. Decoding replaces it.
	return payload, !lone || decodeHistory(payload) == nil
}

// decodeHistory decodes the members decodeRequest left as text.
func decodeHistory(payload map[string]any) error {
	for _, key := range historyMembers {
		raw, ok := payload[key].(jsontree.Raw)
		if !ok {
			continue
		}
		value, err := jsontree.DecodeAll(string(raw))
		if err != nil {
			return errors.New("Expected a JSON inference request")
		}
		payload[key] = value
	}
	return nil
}

// forwardsHistory reports whether the provider can get the history as the
// client sent it. Translation, saved responses and token estimates need the
// decoded form.
func (p *preparedInference) forwardsHistory(r *http.Request, payload map[string]any) bool {
	if p.client != p.upstream || p.count {
		return false
	}
	if p.client == responsesProtocol && (payload["store"] == true || payload["previous_response_id"] != nil || r.Context().Value(socketCacheKey{}) != nil) {
		return false
	}
	for _, key := range historyMembers {
		if raw, ok := payload[key].(jsontree.Raw); ok && !forwardableJSON(string(raw)) {
			return false
		}
	}
	return true
}

// forwardableJSON reports whether text can go to a provider unchanged. A
// reasoning wrapper has to be opened first. Decoding repairs invalid UTF-8,
// which a provider would refuse.
func forwardableJSON(text string) bool {
	return !strings.Contains(text, reasoningStatePrefix) && utf8.ValidString(text)
}
