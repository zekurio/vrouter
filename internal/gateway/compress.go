package gateway

import (
	"compress/gzip"
	"io"
	"net/http"
	"strconv"
	"strings"
	"sync"
)

// A body that fits one packet gains nothing from compression.
const compressFrom = 1400

//nolint:gochecknoglobals // a pool is only useful when every request shares it
var gzipWriters = sync.Pool{New: func() any {
	writer, _ := gzip.NewWriterLevel(io.Discard, gzip.BestSpeed) // the level is valid
	return writer
}}

// compressed gzips the answers of a management endpoint for a client that
// accepts it. The dashboard polls some that run to hundreds of kilobytes.
func compressed(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Vary", "Accept-Encoding")
		if !acceptsEncoding(r.Header.Get("Accept-Encoding"), "gzip") {
			next(w, r)
			return
		}
		body := &compressedBody{ResponseWriter: w, status: http.StatusOK}
		defer body.close()
		next(body, r)
	}
}

// compressedBody decides by the first write, which holds the whole body when
// writeJSON answers.
type compressedBody struct {
	http.ResponseWriter

	status  int
	started bool
	gzip    *gzip.Writer
}

func (b *compressedBody) WriteHeader(status int) {
	if !b.started {
		b.status = status
	}
}

func (b *compressedBody) Write(p []byte) (int, error) {
	if !b.started {
		b.start(len(p))
	}
	if b.gzip != nil {
		return b.gzip.Write(p)
	}
	return b.ResponseWriter.Write(p)
}

func (b *compressedBody) start(size int) {
	b.started = true
	if size >= compressFrom {
		b.Header().Set("Content-Encoding", "gzip")
		b.gzip, _ = gzipWriters.Get().(*gzip.Writer)
		b.gzip.Reset(b.ResponseWriter)
	}
	b.ResponseWriter.WriteHeader(b.status)
}

func (b *compressedBody) close() {
	if !b.started {
		b.start(0)
	}
	if b.gzip == nil {
		return
	}
	_ = b.gzip.Close()
	b.gzip.Reset(io.Discard)
	gzipWriters.Put(b.gzip)
}

// acceptsEncoding reports whether an Accept-Encoding header allows a coding.
func acceptsEncoding(header, coding string) bool {
	for part := range strings.SplitSeq(header, ",") {
		name, params, _ := strings.Cut(part, ";")
		if !strings.EqualFold(strings.TrimSpace(name), coding) {
			continue
		}
		weight, found := strings.CutPrefix(strings.TrimSpace(params), "q=")
		value, err := strconv.ParseFloat(weight, 64)
		return !found || err != nil || value > 0
	}
	return false
}
