package jsontree

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"maps"
	"math/bits"
	"slices"
	"strconv"
	"strings"
	"sync"
	"unicode/utf8"
)

// Marshal encodes a value the way json.Marshal does: object keys sorted, and
// <, > and & escaped.
func Marshal(value any) ([]byte, error) {
	buf, _ := buffers.Get().(*[]byte)
	defer buffers.Put(buf)
	out, err := marshalInto(buf, value)
	if err != nil {
		return nil, err
	}
	return bytes.Clone(out), nil
}

// Encode writes one newline-terminated JSON value in a single write.
func Encode(w io.Writer, value any) error {
	buf, _ := buffers.Get().(*[]byte)
	defer buffers.Put(buf)
	out, err := marshalInto(buf, value)
	if err != nil {
		return err
	}
	_, err = w.Write(append(out, '\n'))
	return err
}

// maxPooled keeps an unusually large document from staying in memory.
const maxPooled = 1 << 20

var buffers = sync.Pool{New: func() any { return new([]byte) }} //nolint:gochecknoglobals // a pool is shared by design

func marshalInto(buf *[]byte, value any) ([]byte, error) {
	out, err := Append((*buf)[:0], value)
	if cap(out) <= maxPooled {
		*buf = out
	}
	return out, err
}

// Append appends what Marshal returns.
func Append(dst []byte, value any) ([]byte, error) {
	return encoder{html: true}.value(dst, value)
}

// AppendPlain appends the value with <, > and & left as they are.
func AppendPlain(dst []byte, value any) ([]byte, error) {
	return encoder{}.value(dst, value)
}

// AppendView is AppendPlain for a changed view of the value. view gets each
// member of each object and returns the value to write, or false to leave the
// member out.
func AppendView(dst []byte, value any, view func(key string, value any) (any, bool)) ([]byte, error) {
	return encoder{view: view}.value(dst, value)
}

// AppendString appends the JSON string for s, escaped as Marshal does.
func AppendString(dst []byte, s string) []byte { return encoder{html: true}.text(dst, s) }

// MarshalMembers encodes an object like Marshal and also returns the part of
// the result that holds each member. size is a guess at the length of the
// result.
func MarshalMembers(object map[string]any, size int) ([]byte, map[string]json.RawMessage, error) {
	type span struct{ start, end int }
	spans := make(map[string]span, len(object))
	body := append(make([]byte, 0, size), '{')
	for i, key := range slices.Sorted(maps.Keys(object)) {
		if i > 0 {
			body = append(body, ',')
		}
		body = append(AppendString(body, key), ':')
		start := len(body)
		var err error
		if body, err = Append(body, object[key]); err != nil {
			return nil, nil, err
		}
		spans[key] = span{start, len(body)}
	}
	body = append(body, '}')
	members := make(map[string]json.RawMessage, len(spans))
	for key, at := range spans {
		members[key] = json.RawMessage(body[at.start:at.end:at.end])
	}
	return body, members, nil
}

// Object encodes members that already hold JSON written by this package.
func Object(members map[string]json.RawMessage) []byte {
	size := 2
	keys := make([]string, 0, len(members))
	for key, value := range members {
		keys = append(keys, key)
		size += len(key) + len(value) + 4
	}
	slices.Sort(keys)
	dst := append(make([]byte, 0, size), '{')
	for i, key := range keys {
		if i > 0 {
			dst = append(dst, ',')
		}
		dst = append(AppendString(dst, key), ':')
		if value := members[key]; value == nil {
			dst = append(dst, "null"...)
		} else {
			dst = append(dst, value...)
		}
	}
	return append(dst, '}')
}

// Raw is a value that stays the valid JSON text it was sent as.
type Raw string

type encoder struct {
	html bool
	view func(key string, value any) (any, bool)
}

func (e encoder) value(dst []byte, value any) ([]byte, error) {
	switch v := value.(type) {
	case nil:
		return append(dst, "null"...), nil
	case string:
		return e.text(dst, v), nil
	case json.Number:
		return appendNumber(dst, v)
	case Raw:
		return append(dst, v...), nil
	case bool:
		return strconv.AppendBool(dst, v), nil
	case int:
		return strconv.AppendInt(dst, int64(v), 10), nil
	case int64:
		return strconv.AppendInt(dst, v, 10), nil
	case []any:
		return e.array(dst, v)
	case map[string]any:
		return e.object(dst, v)
	}
	var out bytes.Buffer
	other := json.NewEncoder(&out)
	other.SetEscapeHTML(e.html)
	if err := other.Encode(value); err != nil {
		return dst, err
	}
	return append(dst, bytes.TrimSuffix(out.Bytes(), []byte("\n"))...), nil
}

func appendNumber(dst []byte, n json.Number) ([]byte, error) {
	if n == "" {
		return append(dst, '0'), nil
	}
	if scanNumber(string(n), 0) != len(n) {
		return dst, fmt.Errorf("invalid number literal %q", string(n))
	}
	return append(dst, n...), nil
}

func (e encoder) array(dst []byte, elements []any) ([]byte, error) {
	if elements == nil {
		return append(dst, "null"...), nil
	}
	dst = append(dst, '[')
	for i, value := range elements {
		if i > 0 {
			dst = append(dst, ',')
		}
		var err error
		if dst, err = e.value(dst, value); err != nil {
			return dst, err
		}
	}
	return append(dst, ']'), nil
}

type member struct {
	key   string
	value any
}

func (e encoder) object(dst []byte, members map[string]any) ([]byte, error) {
	if members == nil {
		return append(dst, "null"...), nil
	}
	var room [12]member
	sorted := room[:0]
	for key, value := range members {
		if e.view != nil {
			var keep bool
			if value, keep = e.view(key, value); !keep {
				continue
			}
		}
		sorted = append(sorted, member{key, value})
	}
	slices.SortFunc(sorted, func(a, b member) int { return strings.Compare(a.key, b.key) })
	dst = append(dst, '{')
	for i, m := range sorted {
		if i > 0 {
			dst = append(dst, ',')
		}
		dst = append(e.text(dst, m.key), ':')
		var err error
		if dst, err = e.value(dst, m.value); err != nil {
			return dst, err
		}
	}
	return append(dst, '}'), nil
}

const hexDigits = "0123456789abcdef"

func (e encoder) text(dst []byte, s string) []byte {
	dst = append(dst, '"')
	start := 0
	for i := e.plain(s, 0); i < len(s); i = e.plain(s, i) {
		c, size := rune(s[i]), 1
		if c >= utf8.RuneSelf {
			c, size = utf8.DecodeRuneInString(s[i:])
		}
		if e.escapes(c, size) {
			dst = appendEscape(append(dst, s[start:i]...), c)
			start = i + size
		}
		i += size
	}
	return append(append(dst, s[start:]...), '"')
}

// plain skips bytes that stand for themselves, eight at a time.
func (e encoder) plain(s string, i int) int {
	for ; i+8 <= len(s); i += 8 {
		x := load(s, i)
		// Setting bit 2 maps " to &, and setting bit 1 maps < to >, so two
		// comparisons find all four. A borrow only spoils the bytes above the
		// first match.
		stop := x | (x - ones*0x20) | ((x ^ ones*'\\') - ones) | (((x | ones*4) ^ ones*'&') - ones)
		if e.html {
			stop |= ((x | ones*2) ^ ones*'>') - ones
		}
		if stop &= highs; stop != 0 {
			return i + bits.TrailingZeros64(stop)/8
		}
	}
	return i
}

// escapes reports whether a character cannot stand for itself. An invalid byte
// arrives as utf8.RuneError of size one.
func (e encoder) escapes(c rune, size int) bool {
	switch c {
	case '"', '\\', '\u2028', '\u2029':
		return true
	case '<', '>', '&':
		return e.html
	case utf8.RuneError:
		return size == 1
	}
	return c < 0x20
}

func appendEscape(dst []byte, c rune) []byte {
	switch c {
	case '"', '\\':
		return append(dst, '\\', byte(c))
	case '\b':
		return append(dst, `\b`...)
	case '\f':
		return append(dst, `\f`...)
	case '\n':
		return append(dst, `\n`...)
	case '\r':
		return append(dst, `\r`...)
	case '\t':
		return append(dst, `\t`...)
	}
	return append(dst, '\\', 'u', hexDigits[c>>12&0xf], hexDigits[c>>8&0xf], hexDigits[c>>4&0xf], hexDigits[c&0xf])
}
