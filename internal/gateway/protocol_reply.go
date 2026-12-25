package gateway

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"

	"vrouter/internal/jsontree"
)

type replyBlock struct {
	key, kind, id, callID, name       string
	index                             int
	done                              bool
	nativeProvider, signature, opaque string
	native                            map[string]any
	tool                              toolIdentity
	// content is the text so far, or the arguments of a tool call.
	content strings.Builder
}

func (b *replyBlock) text() string { return b.content.String() }

type protocolReply struct {
	id, model, status, stop string
	blocks                  []*replyBlock
	tools                   map[string]toolIdentity
	usage                   map[string]any
	errorBody               any
	raw                     map[string]any
	nativeItems             map[int]map[string]any
	started, terminal       bool
	created                 int64
}

// Every event of one reply reports the same creation time.
func (r *protocolReply) createdAt() int64 {
	if r.created == 0 {
		r.created = time.Now().Unix()
	}
	return r.created
}

func (r *protocolReply) find(key string) *replyBlock {
	for _, b := range r.blocks {
		if b.key == key {
			return b
		}
	}
	return nil
}

func (r *protocolReply) responseItem(b *replyBlock, done bool) map[string]any {
	status := "in_progress"
	if done {
		status = "completed"
	}
	if r.status == "incomplete" && done {
		status = "incomplete"
	}
	switch b.kind {
	case "tool":
		item := map[string]any{"type": "function_call", "id": b.id, "call_id": b.callID, "name": b.name, "arguments": b.text(), "status": status}
		if b.tool.namespace != "" {
			item["namespace"] = b.tool.namespace
			item["name"] = b.tool.name
		}
		if b.tool.custom {
			item["type"] = "custom_tool_call"
			item["input"] = str(objectFromJSON(b.text())["input"])
			delete(item, "arguments")
		}
		return item
	case "reasoning":
		item := map[string]any{"type": "reasoning", "id": b.id, "summary": []any{map[string]any{"type": "summary_text", "text": b.text()}}}
		if b.opaque != "" {
			item["encrypted_content"] = b.opaque
		}
		return item
	default:
		content := map[string]any{"type": "output_text", "text": b.text(), "annotations": []any{}}
		if b.kind == "refusal" {
			content = map[string]any{"type": "refusal", "refusal": b.text()}
		}
		return map[string]any{"type": "message", "id": b.id, "role": "assistant", "status": status, "content": []any{content}}
	}
}

// counts returns input, output, cache read, cache write, and reasoning tokens.
func (r *protocolReply) counts() (int64, int64, int64, int64, int64) {
	number := func(v any) int64 {
		switch v := v.(type) {
		case json.Number:
			n, _ := v.Int64()
			return n
		case int64:
			return v
		case int:
			return int64(v)
		case float64:
			return int64(v)
		}
		return 0
	}
	input, output := number(r.usage["input_tokens"]), number(r.usage["output_tokens"])
	var cached, write, reasoning int64
	if detail := object(r.usage["input_tokens_details"]); detail != nil {
		cached = number(detail["cached_tokens"])
	}
	if detail := object(r.usage["output_tokens_details"]); detail != nil {
		reasoning = number(detail["reasoning_tokens"])
	}
	if r.usage["cache_read_input_tokens"] != nil || r.usage["cache_creation_input_tokens"] != nil {
		cached = number(r.usage["cache_read_input_tokens"])
		write = number(r.usage["cache_creation_input_tokens"])
		input += cached + write
	}
	return input, output, cached, write, reasoning
}

func (r *protocolReply) wireUsage(protocol wireProtocol) map[string]any {
	in, out, cache, write, reasoning := r.counts()
	switch protocol {
	case responsesProtocol:
		return map[string]any{"input_tokens": in, "output_tokens": out, "total_tokens": in + out, "input_tokens_details": map[string]any{"cached_tokens": cache}, "output_tokens_details": map[string]any{"reasoning_tokens": reasoning}}
	case messagesProtocol:
		return map[string]any{"input_tokens": in - cache - write, "output_tokens": out, "cache_read_input_tokens": cache, "cache_creation_input_tokens": write}
	case chatProtocol:
		fallthrough
	default:
		return map[string]any{"prompt_tokens": in, "completion_tokens": out, "total_tokens": in + out, "prompt_tokens_details": map[string]any{"cached_tokens": cache}, "completion_tokens_details": map[string]any{"reasoning_tokens": reasoning}}
	}
}

func (r *protocolReply) finishReason(protocol wireProtocol) string {
	if protocol == messagesProtocol {
		if r.status == "incomplete" {
			return "max_tokens"
		}
		if r.stop == "refusal" {
			return "refusal"
		}
		for _, b := range r.blocks {
			if b.kind == "tool" {
				return "tool_use"
			}
		}
		return "end_turn"
	}
	if r.status == "incomplete" {
		return "length"
	}
	for _, b := range r.blocks {
		if b.kind == "tool" {
			return "tool_calls"
		}
	}
	return "stop"
}

func (r *protocolReply) encode(protocol wireProtocol) map[string]any {
	switch protocol {
	case responsesProtocol:
		return r.encodeResponses()
	case messagesProtocol:
		return r.encodeMessages()
	case chatProtocol:
		fallthrough
	default:
		return r.encodeChat()
	}
}

func (r *protocolReply) encodeResponses() map[string]any {
	items := make([]any, 0, len(r.blocks))
	for _, b := range r.blocks {
		items = append(items, r.responseItem(b, r.terminal))
	}
	response := map[string]any{"id": r.id, "object": "response", "created_at": r.createdAt(), "model": r.model, "status": r.status, "output": items, "usage": r.wireUsage(responsesProtocol), "error": r.errorBody, "incomplete_details": nil}
	if r.status == "incomplete" {
		response["incomplete_details"] = map[string]any{"reason": "max_output_tokens"}
	}
	return response
}

func (r *protocolReply) encodeMessages() map[string]any {
	content := []any{}
	for _, b := range r.blocks {
		switch b.kind {
		case "tool":
			content = append(content, map[string]any{"type": "tool_use", "id": b.callID, "name": b.name, "input": objectFromJSON(b.text())})
		case "reasoning":
			content = append(content, map[string]any{"type": "thinking", "thinking": b.text(), "signature": b.opaque})
		default:
			content = append(content, map[string]any{"type": "text", "text": b.text()})
		}
	}
	return map[string]any{"id": r.id, "type": "message", "role": "assistant", "model": r.model, "content": content, "stop_reason": r.finishReason(messagesProtocol), "stop_sequence": nil, "usage": r.wireUsage(messagesProtocol)}
}

func (r *protocolReply) encodeChat() map[string]any {
	message := map[string]any{"role": "assistant", "content": nil}
	text, thought, refusal := "", "", ""
	calls := []any{}
	states := []any{}
	for _, b := range r.blocks {
		switch b.kind {
		case "tool":
			calls = append(calls, map[string]any{"id": b.callID, "type": "function", "function": map[string]any{"name": b.name, "arguments": b.text()}})
		case "reasoning":
			thought += b.text()
			if b.opaque != "" {
				states = append(states, b.opaque)
			}
		case "refusal":
			refusal += b.text()
		default:
			text += b.text()
		}
	}
	if text != "" {
		message["content"] = text
	}
	if thought != "" {
		message["reasoning_content"] = thought
	}
	if len(states) > 0 {
		states[0] = chatReasoningWithOrder(str(states[0]), r.blocks)
		message["vrouter_reasoning"] = states
	}
	if refusal != "" {
		message["refusal"] = refusal
	}
	if len(calls) > 0 {
		message["tool_calls"] = calls
	}
	return map[string]any{"id": r.id, "object": "chat.completion", "created": r.createdAt(), "model": r.model, "choices": []any{map[string]any{"index": 0, "message": message, "finish_reason": r.finishReason(chatProtocol)}}, "usage": r.wireUsage(chatProtocol)}
}

type protocolEmitter struct {
	w            http.ResponseWriter
	protocol     wireProtocol
	reply        *protocolReply
	sequence     int
	includeUsage bool
	// frame is the memory of the last event, kept for the next.
	frame []byte
	// unsent is set while events wait in the response buffer.
	unsent bool
}

type protocolWriteError struct{ error }

func (e *protocolEmitter) event(name string, body any) error {
	if m := object(body); m != nil && e.protocol == responsesProtocol {
		m["sequence_number"] = e.sequence
		e.sequence++
	}
	frame, err := jsontree.Append(e.open(name), body)
	if err != nil {
		return err
	}
	return e.send(frame)
}

// open starts the frame of an event, reusing the memory of the last one.
func (e *protocolEmitter) open(name string) []byte {
	frame := e.frame[:0]
	if e.protocol != chatProtocol {
		frame = append(append(append(frame, "event: "...), name...), '\n')
	}
	return append(frame, "data: "...)
}

// send ends a frame and writes it to the response buffer.
func (e *protocolEmitter) send(frame []byte) error {
	frame = append(frame, "\n\n"...)
	e.frame = frame
	if _, err := e.w.Write(frame); err != nil {
		return protocolWriteError{err}
	}
	e.unsent = true
	return nil
}

// flush sends the buffered events to the client.
func (e *protocolEmitter) flush() error {
	if !e.unsent {
		return nil
	}
	e.unsent = false
	if err := http.NewResponseController(e.w).Flush(); err != nil {
		return protocolWriteError{err}
	}
	return nil
}

// flushingReader sends the events made from earlier provider bytes before it
// waits for more. Events that arrived together leave together.
type flushingReader struct {
	source  io.Reader
	emitter *protocolEmitter
}

func (r *flushingReader) Read(p []byte) (int, error) {
	if err := r.emitter.flush(); err != nil {
		return 0, err
	}
	return r.source.Read(p)
}

func (e *protocolEmitter) chat(delta map[string]any, finish any, usage bool) error {
	choices := []any{map[string]any{"index": 0, "delta": delta, "finish_reason": finish}}
	if usage {
		choices = []any{}
	}
	body := map[string]any{"id": e.reply.id, "object": "chat.completion.chunk", "created": e.reply.createdAt(), "model": e.reply.model, "choices": choices}
	if usage {
		body["usage"] = e.reply.wireUsage(chatProtocol)
	}
	return e.event("", body)
}

func (e *protocolEmitter) begin() error {
	if e.reply.started {
		return nil
	}
	e.reply.started = true
	if e.reply.id == "" {
		id, _ := secureID()
		e.reply.id = "resp_" + id
	}
	if e.reply.status == "" {
		e.reply.status = "in_progress"
	}
	switch e.protocol {
	case responsesProtocol:
		if err := e.event("response.created", map[string]any{"type": "response.created", "response": e.reply.encode(responsesProtocol)}); err != nil {
			return err
		}
		return e.event("response.in_progress", map[string]any{"type": "response.in_progress", "response": e.reply.encode(responsesProtocol)})
	case messagesProtocol:
		message := e.reply.encode(messagesProtocol)
		message["stop_reason"] = nil
		return e.event("message_start", map[string]any{"type": "message_start", "message": message})
	case chatProtocol:
		fallthrough
	default:
		return e.chat(map[string]any{"role": "assistant", "content": ""}, nil, false)
	}
}

func (e *protocolEmitter) start(b *replyBlock) error {
	if err := e.begin(); err != nil {
		return err
	}
	switch e.protocol {
	case responsesProtocol:
		return e.startResponses(b)
	case messagesProtocol:
		block := map[string]any{"type": "text", "text": ""}
		if b.kind == "tool" {
			block = map[string]any{"type": "tool_use", "id": b.callID, "name": b.name, "input": map[string]any{}}
		}
		if b.kind == "reasoning" {
			block = map[string]any{"type": "thinking", "thinking": ""}
		}
		return e.event("content_block_start", map[string]any{"type": "content_block_start", "index": b.index, "content_block": block})
	case chatProtocol:
		fallthrough
	default:
		if b.kind == "tool" {
			return e.chat(map[string]any{"tool_calls": []any{map[string]any{"index": e.toolIndex(b), "id": b.callID, "type": "function", "function": map[string]any{"name": b.name, "arguments": ""}}}}, nil, false)
		}
		return nil
	}
}

func (e *protocolEmitter) startResponses(b *replyBlock) error {
	item := e.reply.responseItem(b, false)
	if b.kind == "reasoning" {
		item["summary"] = []any{}
	} else if b.kind != "tool" {
		item["content"] = []any{}
	}
	if err := e.event("response.output_item.added", map[string]any{"type": "response.output_item.added", "output_index": b.index, "item": item}); err != nil {
		return err
	}
	if b.kind == "tool" {
		return nil
	}
	if b.kind == "reasoning" {
		return e.event("response.reasoning_summary_part.added", map[string]any{"type": "response.reasoning_summary_part.added", "item_id": b.id, "output_index": b.index, "summary_index": 0, "part": map[string]any{"type": "summary_text", "text": ""}})
	}
	part := map[string]any{"type": "output_text", "text": "", "annotations": []any{}}
	if b.kind == "refusal" {
		part = map[string]any{"type": "refusal", "refusal": ""}
	}
	return e.event("response.content_part.added", map[string]any{"type": "response.content_part.added", "item_id": b.id, "output_index": b.index, "content_index": 0, "part": part})
}

func (e *protocolEmitter) toolIndex(b *replyBlock) int {
	n := 0
	for _, item := range e.reply.blocks {
		if item == b {
			return n
		}
		if item.kind == "tool" {
			n++
		}
	}
	return n
}

func (e *protocolEmitter) delta(b *replyBlock, delta string) error {
	if delta == "" {
		return nil
	}
	switch e.protocol {
	case responsesProtocol:
		return e.deltaResponses(b, delta)
	case messagesProtocol:
		field, kind := "text", "text_delta"
		if b.kind == "tool" {
			field, kind = "partial_json", "input_json_delta"
		}
		if b.kind == "reasoning" {
			field, kind = "thinking", "thinking_delta"
		}
		frame := append(e.open("content_block_delta"), `{"delta":{"`+field+`":`...)
		frame = append(jsontree.AppendString(frame, delta), `,"type":"`+kind+`"},"index":`...)
		return e.send(append(strconv.AppendInt(frame, int64(b.index), 10), `,"type":"content_block_delta"}`...))
	case chatProtocol:
		fallthrough
	default:
		return e.deltaChat(b, delta)
	}
}

// The delta events are written by hand, with the keys in the order Marshal
// sorts them. A stream is mostly deltas.
func (e *protocolEmitter) deltaChat(b *replyBlock, delta string) error {
	frame := append(e.open(""), `{"choices":[{"delta":`...)
	switch b.kind {
	case "tool":
		frame = append(jsontree.AppendString(append(frame, `{"tool_calls":[{"function":{"arguments":`...), delta), `},"index":`...)
		frame = append(strconv.AppendInt(frame, int64(e.toolIndex(b)), 10), `}]}`...)
	case "reasoning":
		frame = append(jsontree.AppendString(append(frame, `{"reasoning_content":`...), delta), '}')
	case "refusal":
		frame = append(jsontree.AppendString(append(frame, `{"refusal":`...), delta), '}')
	default:
		frame = append(jsontree.AppendString(append(frame, `{"content":`...), delta), '}')
	}
	frame = strconv.AppendInt(append(frame, `,"finish_reason":null,"index":0}],"created":`...), e.reply.createdAt(), 10)
	frame = jsontree.AppendString(append(frame, `,"id":`...), e.reply.id)
	frame = jsontree.AppendString(append(frame, `,"model":`...), e.reply.model)
	return e.send(append(frame, `,"object":"chat.completion.chunk"}`...))
}

func (e *protocolEmitter) deltaResponses(b *replyBlock, delta string) error {
	if b.tool.custom {
		return nil
	}
	name, content, summary := "response.output_text.delta", `"content_index":0,`, ""
	switch b.kind {
	case "tool":
		name, content = "response.function_call_arguments.delta", ""
	case "reasoning":
		name, content, summary = "response.reasoning_summary_text.delta", "", `,"summary_index":0`
	case "refusal":
		name = "response.refusal.delta"
	}
	frame := append(append(e.open(name), '{'), content...)
	frame = jsontree.AppendString(append(frame, `"delta":`...), delta)
	frame = jsontree.AppendString(append(frame, `,"item_id":`...), b.id)
	frame = strconv.AppendInt(append(frame, `,"output_index":`...), int64(b.index), 10)
	frame = strconv.AppendInt(append(frame, `,"sequence_number":`...), int64(e.sequence), 10)
	e.sequence++
	return e.send(append(append(frame, summary...), `,"type":"`+name+`"}`...))
}

func (e *protocolEmitter) stop(b *replyBlock) error {
	if b.done {
		return nil
	}
	if err := prepareReplyReasoning(b); err != nil {
		return err
	}
	b.done = true
	switch e.protocol {
	case responsesProtocol:
		return e.stopResponses(b)
	case messagesProtocol:
		if b.kind == "reasoning" {
			if err := e.event("content_block_delta", map[string]any{"type": "content_block_delta", "index": b.index, "delta": map[string]any{"type": "signature_delta", "signature": b.opaque}}); err != nil {
				return err
			}
		}
		return e.event("content_block_stop", map[string]any{"type": "content_block_stop", "index": b.index})
	case chatProtocol:
		if b.kind == "reasoning" && b.opaque != "" {
			return e.chat(map[string]any{"vrouter_reasoning": []any{b.opaque}}, nil, false)
		}
	}
	return nil
}

func (e *protocolEmitter) stopResponses(b *replyBlock) error {
	name, value, field := "response.output_text.done", "text", "content_index"
	if b.kind == "tool" {
		name, value, field = "response.function_call_arguments.done", "arguments", ""
	}
	if b.kind == "reasoning" {
		name, field = "response.reasoning_summary_text.done", "summary_index"
	}
	if b.kind == "refusal" {
		name, value = "response.refusal.done", "refusal"
	}
	if b.tool.custom {
		input := str(objectFromJSON(b.text())["input"])
		if err := e.event("response.custom_tool_call_input.delta", map[string]any{"type": "response.custom_tool_call_input.delta", "item_id": b.id, "output_index": b.index, "delta": input}); err != nil {
			return err
		}
		if err := e.event("response.custom_tool_call_input.done", map[string]any{"type": "response.custom_tool_call_input.done", "item_id": b.id, "output_index": b.index, "input": input}); err != nil {
			return err
		}
		return e.event("response.output_item.done", map[string]any{"type": "response.output_item.done", "output_index": b.index, "item": e.reply.responseItem(b, true)})
	}
	body := map[string]any{"type": name, "item_id": b.id, "output_index": b.index, value: b.text()}
	if field != "" {
		body[field] = 0
	}
	if err := e.event(name, body); err != nil {
		return err
	}
	if b.kind == "reasoning" {
		if err := e.event("response.reasoning_summary_part.done", map[string]any{"type": "response.reasoning_summary_part.done", "item_id": b.id, "output_index": b.index, "summary_index": 0, "part": map[string]any{"type": "summary_text", "text": b.text()}}); err != nil {
			return err
		}
	} else if b.kind != "tool" {
		if err := e.event("response.content_part.done", map[string]any{"type": "response.content_part.done", "item_id": b.id, "output_index": b.index, "content_index": 0, "part": list(e.reply.responseItem(b, true)["content"])[0]}); err != nil {
			return err
		}
	}
	return e.event("response.output_item.done", map[string]any{"type": "response.output_item.done", "output_index": b.index, "item": e.reply.responseItem(b, true)})
}

func (e *protocolEmitter) finish() error {
	if err := e.end(); err != nil {
		return err
	}
	return e.flush()
}

// end sends the closing events of the reply.
func (e *protocolEmitter) end() error {
	if err := e.begin(); err != nil {
		return err
	}
	for _, b := range e.reply.blocks {
		if err := e.stop(b); err != nil {
			return err
		}
	}
	switch e.protocol {
	case responsesProtocol:
		name := "response.completed"
		if e.reply.status == "incomplete" {
			name = "response.incomplete"
		}
		if e.reply.errorBody != nil {
			name = "response.failed"
		}
		return e.event(name, map[string]any{"type": name, "response": e.reply.encode(responsesProtocol)})
	case messagesProtocol:
		if e.reply.errorBody != nil {
			return e.event("error", map[string]any{"type": "error", "error": e.reply.errorBody})
		}
		if err := e.event("message_delta", map[string]any{"type": "message_delta", "delta": map[string]any{"stop_reason": e.reply.finishReason(messagesProtocol), "stop_sequence": nil}, "usage": e.reply.wireUsage(messagesProtocol)}); err != nil {
			return err
		}
		return e.event("message_stop", map[string]any{"type": "message_stop"})
	case chatProtocol:
		fallthrough
	default:
		return e.finishChat()
	}
}

// finishChat sends the ordered reasoning state, the finish reason, usage,
// and the [DONE] marker.
func (e *protocolEmitter) finishChat() error {
	if e.reply.errorBody != nil {
		return e.event("", map[string]any{"error": e.reply.errorBody})
	}
	for _, b := range e.reply.blocks {
		if b.kind != "reasoning" || b.opaque == "" {
			continue
		}
		if err := e.chat(map[string]any{"vrouter_reasoning": []any{chatReasoningWithOrder(b.opaque, e.reply.blocks)}}, nil, false); err != nil {
			return err
		}
		break
	}
	if err := e.chat(map[string]any{}, e.reply.finishReason(chatProtocol), false); err != nil {
		return err
	}
	if e.includeUsage {
		if err := e.chat(map[string]any{}, nil, true); err != nil {
			return err
		}
	}
	return e.send(append(e.open(""), "[DONE]"...))
}

// A sink keeps the assembled reply and sends each delta as it arrives.
type replySink struct {
	reply   *protocolReply
	emitter *protocolEmitter
	native  bool
	account storedAccount
}

func (s *replySink) begin() error {
	if s.emitter != nil {
		return s.emitter.begin()
	}
	if s.reply.id == "" {
		id, _ := secureID()
		s.reply.id = "resp_" + id
	}
	return nil
}

func (s *replySink) start(key, kind, id, callID, name string) (*replyBlock, error) {
	if b := s.reply.find(key); b != nil {
		return b, nil
	}
	if id == "" {
		id, _ = secureID()
		id = "item_" + id
	}
	for _, b := range s.reply.blocks {
		if b.id == id {
			id += "_" + strconv.Itoa(len(s.reply.blocks))
			break
		}
	}
	b := &replyBlock{key: key, kind: kind, id: id, callID: callID, name: name, index: len(s.reply.blocks)}
	b.tool = s.reply.tools[name]
	if err := s.begin(); err != nil {
		return nil, err
	}
	s.reply.blocks = append(s.reply.blocks, b)
	if s.emitter != nil {
		if err := s.emitter.start(b); err != nil {
			return nil, err
		}
	}
	return b, nil
}

func (s *replySink) append(b *replyBlock, text string) error {
	if b == nil {
		return errors.New("Provider sent a delta without a content block")
	}
	if b.done {
		return errors.New("Provider sent a delta after its content block ended")
	}
	if len(b.text())+len(text) > 16<<20 {
		return errors.New("Provider output exceeds 16 MiB per content block")
	}
	b.content.WriteString(text)
	if s.emitter != nil {
		return s.emitter.delta(b, text)
	}
	return nil
}

func (s *replySink) full(b *replyBlock, text string) error {
	if text == b.text() {
		return nil
	}
	if !strings.HasPrefix(text, b.text()) {
		return errors.New("Provider final content does not match its stream")
	}
	return s.append(b, strings.TrimPrefix(text, b.text()))
}

func (s *replySink) stop(b *replyBlock) error {
	if b == nil {
		return nil
	}
	if err := prepareReplyReasoning(b); err != nil {
		return err
	}
	if s.emitter != nil {
		return s.emitter.stop(b)
	}
	b.done = true
	return nil
}

func (s *replySink) finish() error {
	s.reply.terminal = true
	if s.reply.errorBody != nil {
		s.reply.errorBody = safeProtocolError(s.reply.errorBody, s.account)
	}
	for _, b := range s.reply.blocks {
		if err := prepareReplyReasoning(b); err != nil {
			return err
		}
		if b.kind == "tool" && objectFromJSON(b.text()) == nil && s.reply.status == "completed" {
			return errors.New("Provider returned invalid tool arguments")
		}
	}
	if s.emitter != nil {
		return s.emitter.finish()
	}
	return nil
}
