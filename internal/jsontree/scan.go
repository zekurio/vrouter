// Package jsontree reads and writes JSON held as plain Go values:
// map[string]any, []any, string, json.Number, bool and nil. It accepts,
// rejects and produces the same JSON as encoding/json with UseNumber, without
// the cost of reflection. It can also walk an object without decoding it.
package jsontree

import (
	"errors"
	"math/bits"
)

// maxDepth is the nesting limit of encoding/json.
const maxDepth = 10000

var errInvalid = errors.New("invalid JSON")

type text interface{ ~string | ~[]byte }

const (
	ones  = 0x0101010101010101
	highs = 0x8080808080808080
)

// load reads eight bytes at i, the first one lowest.
func load[S text](s S, i int) uint64 {
	_ = s[i+7]
	return uint64(s[i]) | uint64(s[i+1])<<8 | uint64(s[i+2])<<16 | uint64(s[i+3])<<24 |
		uint64(s[i+4])<<32 | uint64(s[i+5])<<40 | uint64(s[i+6])<<48 | uint64(s[i+7])<<56
}

// stringScan describes a JSON string found in the source.
type stringScan struct {
	// end is the index after the closing quote.
	end int
	// escaped and high report escapes and bytes outside ASCII.
	escaped, high bool
	// lone reports an escaped half of a surrogate pair without the other.
	lone bool
}

// scanString checks the string whose opening quote is at i.
func scanString[S text](s S, i int) (stringScan, bool) {
	var found stringScan
	var high uint64
	i++
	for {
		// Skip eight bytes at a time to the next quote, backslash or control
		// character. A borrow only spoils the bytes above the first match.
		for i+8 <= len(s) {
			x := load(s, i)
			stop := ((x - ones*0x20) | ((x ^ ones*'"') - ones) | ((x ^ ones*'\\') - ones)) &^ x & highs
			if stop != 0 {
				skip := bits.TrailingZeros64(stop) &^ 7
				high |= x & (1<<skip - 1)
				i += skip / 8
				break
			}
			high |= x
			i += 8
		}
		if i >= len(s) {
			return found, false
		}
		switch c := s[i]; {
		case c == '"':
			found.end, found.high = i+1, high&highs != 0
			return found, true
		case c == '\\':
			next := scanEscape(s, i)
			if next < 0 {
				return found, false
			}
			if s[i+1] == 'u' && s[i+2]|0x20 == 'd' && s[i+3] >= '8' {
				paired := hasLowSurrogate(s, i, next)
				if paired {
					next += 6
				}
				found.lone = found.lone || !paired
			}
			found.escaped, i = true, next
		case c < 0x20:
			return found, false
		default:
			high |= uint64(c)
			i++
		}
	}
}

// scanEscape returns the index after the escape at i, or -1.
func scanEscape[S text](s S, i int) int {
	if i+1 >= len(s) {
		return -1
	}
	switch s[i+1] {
	case '"', '\\', '/', 'b', 'f', 'n', 'r', 't':
		return i + 2
	case 'u':
		if i+6 > len(s) {
			return -1
		}
		for _, c := range []byte(s[i+2 : i+6]) {
			if unhex(c) < 0 {
				return -1
			}
		}
		return i + 6
	}
	return -1
}

// hasLowSurrogate reports whether the surrogate escape at i is the first half
// of a pair and the second half follows at next.
func hasLowSurrogate[S text](s S, i, next int) bool {
	return unhex(s[i+3]) < 0xc && hasAt(s, next, `\u`) && scanEscape(s, next) > 0 &&
		s[next+2]|0x20 == 'd' && unhex(s[next+3]) >= 0xc
}

func unhex(c byte) rune {
	switch {
	case c >= '0' && c <= '9':
		return rune(c - '0')
	case c >= 'a' && c <= 'f':
		return rune(c - 'a' + 10)
	case c >= 'A' && c <= 'F':
		return rune(c - 'A' + 10)
	}
	return -1
}

func scanDigits[S text](s S, i int) int {
	for i < len(s) && s[i] >= '0' && s[i] <= '9' {
		i++
	}
	return i
}

// scanNumber returns the index after the number at i, or -1.
func scanNumber[S text](s S, i int) int {
	if i < len(s) && s[i] == '-' {
		i++
	}
	if i < len(s) && s[i] == '0' {
		i++
	} else if end := scanDigits(s, i); end > i {
		i = end
	} else {
		return -1
	}
	if i < len(s) && s[i] == '.' {
		end := scanDigits(s, i+1)
		if end == i+1 {
			return -1
		}
		i = end
	}
	if i < len(s) && (s[i] == 'e' || s[i] == 'E') {
		return scanExponent(s, i+1)
	}
	return i
}

func scanExponent[S text](s S, i int) int {
	if i < len(s) && (s[i] == '+' || s[i] == '-') {
		i++
	}
	if end := scanDigits(s, i); end > i {
		return end
	}
	return -1
}

func skipSpace[S text](s S, i int) int {
	for i < len(s) && (s[i] == ' ' || s[i] == '\n' || s[i] == '\r' || s[i] == '\t') {
		i++
	}
	return i
}

func hasAt[S text](s S, i int, word string) bool {
	return len(s)-i >= len(word) && string(s[i:i+len(word)]) == word
}

// skipValue returns the index after the value at i, or -1 when it is not
// valid JSON. It sets lone when a string holds a lone surrogate.
func skipValue[S text](s S, i, depth int, lone *bool) int {
	if i >= len(s) || depth > maxDepth {
		return -1
	}
	switch s[i] {
	case '"':
		if found, ok := scanString(s, i); ok {
			*lone = *lone || found.lone
			return found.end
		}
		return -1
	case '{':
		return skipMembers(s, i, depth+1, lone, nil)
	case '[':
		return skipElements(s, i, depth+1, lone, nil)
	case 't':
		return skipWord(s, i, "true")
	case 'f':
		return skipWord(s, i, "false")
	case 'n':
		return skipWord(s, i, "null")
	}
	return scanNumber(s, i)
}

// separator reads what follows an element or a member. It returns the index of
// the next one and true, or the index after the closing byte and false. The index
// is -1 when neither follows.
func separator[S text](s S, i int, closing byte) (int, bool) {
	i = skipSpace(s, i)
	switch {
	case i >= len(s):
		return -1, false
	case s[i] == ',':
		return skipSpace(s, i+1), true
	case s[i] == closing:
		return i + 1, false
	}
	return -1, false
}

func skipWord[S text](s S, i int, word string) int {
	if hasAt(s, i, word) {
		return i + len(word)
	}
	return -1
}

// skipElements checks the array at i and passes each element to visit.
func skipElements[S text](s S, i, depth int, lone *bool, visit func(value S)) int {
	if depth > maxDepth {
		return -1
	}
	i = skipSpace(s, i+1)
	if i < len(s) && s[i] == ']' {
		return i + 1
	}
	for more := true; more; {
		end := skipValue(s, i, depth, lone)
		if end < 0 {
			return -1
		}
		if visit != nil {
			visit(s[i:end])
		}
		i, more = separator(s, end, ']')
	}
	return i
}

// skipMembers checks the object at i and passes each member to visit, the key
// without its quotes and with any escapes left in.
func skipMembers[S text](s S, i, depth int, lone *bool, visit func(key, value S)) int {
	if depth > maxDepth {
		return -1
	}
	i = skipSpace(s, i+1)
	if i < len(s) && s[i] == '}' {
		return i + 1
	}
	for more := true; more; {
		key, start := scanKey(s, i)
		if start < 0 {
			return -1
		}
		*lone = *lone || key.lone
		end := skipValue(s, start, depth, lone)
		if end < 0 {
			return -1
		}
		if visit != nil {
			visit(s[i+1:key.end-1], s[start:end])
		}
		i, more = separator(s, end, '}')
	}
	return i
}

// scanKey reads the member name at i and returns where its value starts, or
// -1.
func scanKey[S text](s S, i int) (stringScan, int) {
	if i >= len(s) || s[i] != '"' {
		return stringScan{}, -1
	}
	key, ok := scanString(s, i)
	if !ok {
		return key, -1
	}
	i = skipSpace(s, key.end)
	if i >= len(s) || s[i] != ':' {
		return key, -1
	}
	return key, skipSpace(s, i+1)
}

// Members passes each member of the JSON object at the start of data to
// visit. A key comes without its quotes and with any escapes left in, a value
// as it was sent. It returns the index after the object, or -1 when data does
// not start with a valid object, in which case visit may already have seen
// some members.
func Members[S text](data S, visit func(key, value S)) int {
	end, _ := MembersLone(data, visit)
	return end
}

// MembersLone is Members, and also reports whether any string at any depth
// escapes one half of a surrogate pair without the other. Decoding replaces
// those with U+FFFD, as encoding/json does.
func MembersLone[S text](data S, visit func(key, value S)) (int, bool) {
	i := skipSpace(data, 0)
	if i >= len(data) || data[i] != '{' {
		return -1, false
	}
	lone := false
	end := skipMembers(data, i, 1, &lone, visit)
	return end, lone
}

// Elements is Members for the elements of an array.
func Elements[S text](data S, visit func(value S)) int {
	i := skipSpace(data, 0)
	if i >= len(data) || data[i] != '[' {
		return -1
	}
	return skipElements(data, i, 1, new(bool), visit)
}
