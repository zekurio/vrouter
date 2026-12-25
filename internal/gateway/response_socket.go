package gateway

import (
	"bytes"
	"context"
	"errors"
	"io"
	"net/http"
	"time"

	"github.com/coder/websocket"

	"vrouter/internal/jsontree"
)

type socketCacheKey struct{}

func (s *server) responsesSocket(w http.ResponseWriter, r *http.Request) {
	conn, err := websocket.Accept(w, r, nil)
	if err != nil {
		return
	}
	defer func() { _ = conn.CloseNow() }()
	conn.SetReadLimit(inferenceRequestMax)
	ctx, cancel := context.WithCancel(context.WithValue(r.Context(), socketCacheKey{}, &responseCache{}))
	defer cancel()
	stop := context.AfterFunc(s.background, cancel)
	defer stop()
	// Keep reading control frames while an upstream request is running. A
	// disconnected client cancels the HTTP request and its accounting.
	frames := make(chan []byte, 1)
	go readSocket(ctx, cancel, conn, frames)
	for {
		select {
		case <-ctx.Done():
			return
		case <-time.After(historyTTL):
			return
		case data := <-frames:
			writer := &socketWriter{header: make(http.Header), send: func(data []byte) error {
				writeCtx, done := context.WithTimeout(ctx, 30*time.Second)
				defer done()
				return conn.Write(writeCtx, websocket.MessageText, data)
			}}
			if err := s.socketTurn(writer, r.WithContext(ctx), data); err != nil {
				return
			}
		}
	}
}

func readSocket(ctx context.Context, cancel context.CancelFunc, conn *websocket.Conn, frames chan<- []byte) {
	defer cancel()
	for {
		kind, data, err := conn.Read(ctx)
		if err != nil || kind != websocket.MessageText {
			return
		}
		select {
		case frames <- data:
		case <-ctx.Done():
			return
		}
	}
}

func (s *server) socketTurn(w *socketWriter, r *http.Request, data []byte) error {
	body, err := decodeProtocolJSON(data)
	if err != nil || body["type"] != "response.create" {
		return w.failure(400, "Expected a response.create event")
	}
	if len(str(body["stream_id"])) > 512 {
		return w.failure(400, "stream_id is too long")
	}
	w.streamID = str(body["stream_id"])
	delete(body, "stream_id")
	delete(body, "type")
	principal, ok := s.authorizeInference(w, r)
	if !ok {
		return w.err
	}
	if body["generate"] == false {
		return s.warmSocket(w, r, principal, body)
	}
	delete(body, "generate")
	body["stream"] = true
	raw, err := jsontree.Marshal(body)
	if err != nil {
		return err
	}
	r.Method = http.MethodPost
	r.Body = io.NopCloser(bytes.NewReader(raw))
	r.ContentLength = int64(len(raw))
	s.serveInferenceAuthorized(w, r, principal)
	if w.err != nil {
		return w.err
	}
	if !w.terminal {
		return w.failure(502, "Provider stream ended before its terminal event")
	}
	return nil
}

// A warmup creates a continuation without dispatching a generation or
// consuming quota. Only the input items carry over to the next turn.
func (s *server) warmSocket(w *socketWriter, r *http.Request, key inferenceKey, body map[string]any) error {
	model, _ := modelEffort(str(body["model"]))
	if model == "" {
		return w.failure(400, "Choose a model")
	}
	p, ierr := s.inferenceAccountPool(r.Context(), model)
	if ierr != nil {
		return w.failure(ierr.status, ierr.message)
	}
	if ierr := s.prepareTurn(r, &inferenceAttempt{principal: key}, p, body); ierr != nil {
		return w.failure(ierr.status, ierr.message)
	}
	id, err := secureID()
	if err != nil {
		return w.failure(503, "Could not initialize response")
	}
	reply := &protocolReply{id: "resp_" + id, model: model, status: "in_progress"}
	if err := w.event(map[string]any{"type": "response.created", "sequence_number": 0, "response": reply.encodeResponses()}); err != nil {
		return err
	}
	reply.status = "completed"
	result := reply.encodeResponses()
	p.history.save(result)
	return w.event(map[string]any{"type": "response.completed", "sequence_number": 1, "response": result})
}

type socketWriter struct {
	header   http.Header
	status   int
	streamID string
	terminal bool
	err      error
	send     func([]byte) error
}

func (w *socketWriter) Header() http.Header  { return w.header }
func (w *socketWriter) WriteHeader(code int) { w.status = code }
func (w *socketWriter) Flush()               {}
func (w *socketWriter) Write(data []byte) (int, error) {
	if w.status >= 400 {
		body, err := decodeProtocolJSON(data)
		if err != nil {
			return 0, err
		}
		body["type"], body["status"] = "error", w.status
		if msg := str(body["error"]); msg != "" {
			body["error"] = map[string]string{"message": msg, "type": "api_error"}
		}
		w.err = w.event(body)
	} else {
		w.err = responseEvents(data, w.event)
	}
	if w.err != nil {
		return 0, w.err
	}
	return len(data), nil
}

func (w *socketWriter) failure(status int, msg string) error {
	return w.event(map[string]any{"type": "error", "status": status, "error": map[string]string{"type": "invalid_request_error", "message": msg}})
}

func (w *socketWriter) event(body map[string]any) error {
	if w.terminal {
		return errors.New("Event after terminal response")
	}
	switch body["type"] {
	case "response.completed", "response.failed", "response.incomplete", "error":
		w.terminal = true
	}
	if w.streamID != "" {
		body["stream_id"] = w.streamID
	}
	data, err := jsontree.Marshal(body)
	if err != nil {
		return err
	}
	return w.send(data)
}
