package gateway

import (
	"bytes"
	"encoding/json"
	"strings"

	"vrouter/internal/jsontree"
)

// passthroughHoldMax bounds how much a native relay holds back while it waits
// for the end of an SSE event or a JSON body. Past it, bytes pass unchanged.
const passthroughHoldMax = 32 << 20

// passthroughScrubber relays a provider response that is already in the
// client's format. Bytes pass unchanged, except error payloads that would
// echo a credential or a stack trace, which get the same redaction as
// translated errors. SSE is released one whole event at a time and a JSON
// body once it ends, so an error is never split around the check.
type passthroughScrubber struct {
	account storedAccount
	stream  bool
	raw     bool
	// pending holds what the client has not seen, after the released bytes
	// that the last call returned. line is where its first unfinished line
	// starts.
	pending        []byte
	released, line int
}

// next takes provider bytes and returns the bytes ready for the client, which
// stay valid until the following call.
func (s *passthroughScrubber) next(data []byte) []byte {
	if s.raw {
		return data
	}
	s.drop()
	s.pending = append(s.pending, data...)
	if len(s.pending) > passthroughHoldMax {
		s.raw = true
		return s.take()
	}
	if !s.stream {
		return nil
	}
	for {
		line, next, ok := nextSSELine(s.pending, s.line)
		if !ok {
			return scrubSSEEvents(s.pending[:s.released], s.account)
		}
		s.line = next
		if len(line) == 0 {
			s.released = next
		}
	}
}

// drop forgets the bytes the last call released.
func (s *passthroughScrubber) drop() {
	s.pending = s.pending[:copy(s.pending, s.pending[s.released:])]
	s.line -= s.released
	s.released = 0
}

// flush returns whatever is still held back once the provider stops sending.
func (s *passthroughScrubber) flush() []byte {
	s.drop()
	if s.raw || len(s.pending) == 0 {
		return s.take()
	}
	if s.stream {
		out := scrubSSEEvents(s.pending, s.account)
		s.pending = nil
		return out
	}
	out := scrubProviderJSON(s.pending, s.account)
	s.pending = nil
	return out
}

func (s *passthroughScrubber) take() []byte {
	out := s.pending
	s.pending = nil
	return out
}

// nextSSELine returns the line starting at start, the index after its
// terminator, and false while the line is incomplete. A trailing CR waits
// for the next byte, which may complete a CRLF.
func nextSSELine(b []byte, start int) ([]byte, int, bool) {
	end := bytes.IndexByte(b[start:], '\n')
	line := b[start:]
	if end >= 0 {
		line = line[:end]
	}
	if cr := bytes.IndexByte(line, '\r'); cr >= 0 {
		switch after := start + cr + 1; {
		case after == len(b):
			return nil, start, false
		case b[after] == '\n':
			return line[:cr], after + 1, true
		default:
			return line[:cr], after, true
		}
	}
	if end < 0 {
		return nil, start, false
	}
	return line, start + end + 1, true
}

// scrubSSEEvents checks each event in b. A trailing event without its blank
// line, which only reaches here on flush, is checked too.
func scrubSSEEvents(b []byte, a storedAccount) []byte {
	if !mayHoldError(b) {
		return b
	}
	var out bytes.Buffer
	start, pos := 0, 0
	var lines [][]byte
	for {
		line, next, ok := nextSSELine(b, pos)
		if !ok {
			break
		}
		pos = next
		if len(line) > 0 {
			lines = append(lines, line)
			continue
		}
		out.Write(scrubSSEEvent(b[start:next], lines, a))
		start, lines = next, nil
	}
	if pos < len(b) {
		lines = append(lines, bytes.TrimRight(b[pos:], "\r"))
	}
	if start < len(b) {
		out.Write(scrubSSEEvent(b[start:], lines, a))
	}
	return out.Bytes()
}

// scrubSSEEvent returns the event unchanged unless its data is a JSON error
// payload that redaction changes. Then the data lines become one line.
func scrubSSEEvent(event []byte, lines [][]byte, a storedAccount) []byte {
	prefix := []byte("data:")
	first := -1
	var data [][]byte
	for i, line := range lines {
		if value, ok := bytes.CutPrefix(line, prefix); ok {
			if first < 0 {
				first = i
			}
			data = append(data, bytes.TrimPrefix(value, []byte(" ")))
		}
	}
	if first < 0 {
		return event
	}
	body, changed := scrubProviderPayload(bytes.Join(data, []byte("\n")), a)
	if !changed {
		return event
	}
	var out bytes.Buffer
	for i, line := range lines {
		switch {
		case i == first:
			out.WriteString("data: ")
			out.Write(body)
		case bytes.HasPrefix(line, prefix):
			continue
		default:
			out.Write(line)
		}
		out.WriteByte('\n')
	}
	out.WriteByte('\n')
	return out.Bytes()
}

// scrubProviderJSON returns a non-streaming body, redacted when it carries an
// error payload that needs it.
func scrubProviderJSON(body []byte, a storedAccount) []byte {
	if scrubbed, changed := scrubProviderPayload(body, a); changed {
		return scrubbed
	}
	return body
}

// mayHoldError is a quick test for data that cannot carry an error object. An
// escape such as \u0065 could spell the word another way.
func mayHoldError(data []byte) bool {
	return bytes.Contains(data, []byte("error")) || bytes.Contains(data, []byte(`\u00`))
}

// holdsError reports whether a payload has an error where a provider sends
// one. Model output that mentions errors does not count.
func holdsError(data []byte) bool {
	found := false
	check := func(key, value []byte) {
		switch {
		case bytes.IndexByte(key, '\\') >= 0:
			found = true
		case string(key) == "error":
			found = found || value[0] == '{' || value[0] == '"'
		}
	}
	end := jsontree.Members(data, func(key, value []byte) {
		check(key, value)
		switch string(key) {
		case "type":
			found = found || string(value) == `"error"` || bytes.IndexByte(value, '\\') >= 0
		case "response":
			jsontree.Members(value, check)
		}
	})
	return end >= 0 && found
}

// scrubProviderPayload redacts the error objects a provider can send in a
// successful response: a top-level error, a Responses error event, and the
// error of a failed Responses object. It reports whether anything changed.
func scrubProviderPayload(data []byte, a storedAccount) ([]byte, bool) {
	if !mayHoldError(data) || !holdsError(data) {
		return nil, false
	}
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.UseNumber()
	var payload map[string]any
	if decoder.Decode(&payload) != nil || payload == nil {
		return nil, false
	}
	changed := false
	switch e := payload["error"].(type) {
	case map[string]any:
		changed = scrubProviderErrorObject(e, a)
	case string:
		if message := scrubProviderMessage(e, a); message != e {
			payload["error"], changed = message, true
		}
	}
	if payload["type"] == "error" && scrubProviderErrorObject(payload, a) {
		changed = true
	}
	if response, ok := payload["response"].(map[string]any); ok {
		if e, ok := response["error"].(map[string]any); ok && scrubProviderErrorObject(e, a) {
			changed = true
		}
	}
	if !changed {
		return nil, false
	}
	var out bytes.Buffer
	encoder := json.NewEncoder(&out)
	encoder.SetEscapeHTML(false)
	if err := encoder.Encode(payload); err != nil {
		return nil, false
	}
	return bytes.TrimSuffix(out.Bytes(), []byte("\n")), true
}

// scrubProviderErrorObject redacts the message and drops any other string
// field that would echo a credential, as translated errors do.
func scrubProviderErrorObject(o map[string]any, a storedAccount) bool {
	changed := false
	for key, value := range o {
		text, ok := value.(string)
		if !ok {
			continue
		}
		if key == "message" {
			if message := scrubProviderMessage(text, a); message != text {
				o[key], changed = message, true
			}
			continue
		}
		if redactProviderSecrets(text, a) != text {
			delete(o, key)
			changed = true
		}
	}
	return changed
}

// scrubProviderMessage redacts credentials and replaces HTML or stack traces.
// Other text, including its whitespace, is kept as the provider sent it.
func scrubProviderMessage(text string, a storedAccount) string {
	if strings.TrimSpace(text) == "" {
		return text
	}
	if providerMessageUnsafe(text) {
		return providerGenericMessage
	}
	return redactProviderSecrets(text, a)
}
