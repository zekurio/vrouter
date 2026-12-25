package jsontree

import (
	"encoding/json"
	"strings"
	"unicode/utf16"
	"unicode/utf8"
)

// Decode reads the JSON value at the start of src and returns what follows
// it. Strings in the result share src's memory, so clone one that outlives
// the rest of a large document.
func Decode(src string) (any, string, error) {
	d := decoder{src: src}
	i := skipSpace(src, 0)
	value, end, ok := d.value(i, 0)
	if !ok {
		return nil, "", errInvalid
	}
	return value, src[end:], nil
}

// DecodeAll reads src as exactly one JSON value.
func DecodeAll(src string) (any, error) {
	value, rest, err := Decode(src)
	if err == nil && skipSpace(rest, 0) != len(rest) {
		err = errInvalid
	}
	if err != nil {
		return nil, err
	}
	return value, nil
}

type decoder struct {
	src     string
	scratch []byte
}

func (d *decoder) value(i, depth int) (any, int, bool) {
	if i >= len(d.src) {
		return nil, 0, false
	}
	switch d.src[i] {
	case '"':
		found, ok := scanString(d.src, i)
		if !ok {
			return nil, 0, false
		}
		return d.text(i, found), found.end, true
	case '{':
		return d.object(i, depth+1)
	case '[':
		return d.array(i, depth+1)
	case 't':
		return true, i + len("true"), hasAt(d.src, i, "true")
	case 'f':
		return false, i + len("false"), hasAt(d.src, i, "false")
	case 'n':
		return nil, i + len("null"), hasAt(d.src, i, "null")
	}
	end := scanNumber(d.src, i)
	if end < 0 {
		return nil, 0, false
	}
	return json.Number(d.src[i:end]), end, true
}

func (d *decoder) object(i, depth int) (any, int, bool) {
	if depth > maxDepth {
		return nil, 0, false
	}
	members := map[string]any{}
	i = skipSpace(d.src, i+1)
	if i < len(d.src) && d.src[i] == '}' {
		return members, i + 1, true
	}
	for more := true; more; {
		key, start := scanKey(d.src, i)
		if start < 0 {
			return nil, 0, false
		}
		name := d.text(i, key)
		value, end, ok := d.value(start, depth)
		if !ok {
			return nil, 0, false
		}
		members[name] = value
		i, more = separator(d.src, end, '}')
	}
	return members, i, i >= 0
}

func (d *decoder) array(i, depth int) (any, int, bool) {
	if depth > maxDepth {
		return nil, 0, false
	}
	elements := []any{}
	i = skipSpace(d.src, i+1)
	if i < len(d.src) && d.src[i] == ']' {
		return elements, i + 1, true
	}
	for more := true; more; {
		value, end, ok := d.value(i, depth)
		if !ok {
			return nil, 0, false
		}
		elements = append(elements, value)
		i, more = separator(d.src, end, ']')
	}
	return elements, i, i >= 0
}

// text returns the string scanString found at i.
func (d *decoder) text(i int, found stringScan) string {
	raw := d.src[i+1 : found.end-1]
	if found.high && !utf8.ValidString(raw) {
		raw = replaceInvalid(raw)
	}
	if found.escaped {
		d.scratch = unescape(d.scratch[:0], raw)
		raw = string(d.scratch)
	}
	return raw
}

// unescape appends the text of a checked JSON string body.
func unescape(dst []byte, raw string) []byte {
	for {
		i := strings.IndexByte(raw, '\\')
		if i < 0 {
			return append(dst, raw...)
		}
		dst = append(dst, raw[:i]...)
		c := raw[i+1]
		raw = raw[i+2:]
		switch c {
		case 'b':
			c = '\b'
		case 'f':
			c = '\f'
		case 'n':
			c = '\n'
		case 'r':
			c = '\r'
		case 't':
			c = '\t'
		case 'u':
			r := hexRune(raw)
			raw = raw[4:]
			if utf16.IsSurrogate(r) {
				pair := rune(utf8.RuneError)
				if len(raw) >= 6 && raw[0] == '\\' && raw[1] == 'u' {
					pair = utf16.DecodeRune(r, hexRune(raw[2:]))
				}
				if r = pair; pair != utf8.RuneError {
					raw = raw[6:]
				}
			}
			dst = utf8.AppendRune(dst, r)
			continue
		}
		dst = append(dst, c)
	}
}

func hexRune(s string) rune {
	return unhex(s[0])<<12 | unhex(s[1])<<8 | unhex(s[2])<<4 | unhex(s[3])
}

// replaceInvalid turns each invalid byte into U+FFFD, as encoding/json does.
func replaceInvalid(s string) string {
	var b strings.Builder
	for _, r := range s {
		b.WriteRune(r)
	}
	return b.String()
}
