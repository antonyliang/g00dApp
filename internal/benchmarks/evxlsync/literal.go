package evxlsync

import (
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"regexp"
	"strconv"
	"strings"
)

// maxLiteralDepth bounds nesting so a hostile script can't exhaust the stack.
const maxLiteralDepth = 64

var (
	// Unquoted keys may use any script: evxl.app has ranks like 白银.
	identifierRe = regexp.MustCompile(`^[\p{L}\p{Nl}_$][\p{L}\p{Nl}\p{Mn}\p{Mc}\p{Nd}\p{Pc}$]*`)
	numberRe     = regexp.MustCompile(`^-?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?`)
)

// jsConstants maps the constant expressions minifiers emit to JSON, longest
// spelling first where one is a prefix of another.
var jsConstants = []struct{ js, json string }{
	{"!0", "true"}, {"!1", "false"}, {"true", "true"}, {"false", "false"}, {"null", "null"},
}

// LiteralToJSON converts the JavaScript data literal at the start of src to
// JSON, keeping key order. It reads arrays, objects, strings in any quotes,
// numbers, booleans and null; anything that would need evaluating (variables,
// calls, spreads, ${} substitutions) is an error. Text after the literal is
// ignored.
func LiteralToJSON(src string) (json.RawMessage, error) {
	p := literalParser{src: src}
	if err := p.value(0); err != nil {
		return nil, fmt.Errorf("at offset %d: %w", p.pos, err)
	}
	return json.RawMessage(p.out.String()), nil
}

type literalParser struct {
	src string
	pos int
	out strings.Builder
}

func (p *literalParser) rest() string { return p.src[p.pos:] }

func (p *literalParser) skipSpace() {
	p.pos += len(p.rest()) - len(strings.TrimLeft(p.rest(), " \t\r\n"))
}

// accept consumes c, after any whitespace, if it comes next.
func (p *literalParser) accept(c byte) bool {
	p.skipSpace()
	if p.pos < len(p.src) && p.src[p.pos] == c {
		p.pos++
		return true
	}
	return false
}

func (p *literalParser) value(depth int) error {
	if depth > maxLiteralDepth {
		return errors.New("literal is nested too deeply")
	}
	p.skipSpace()
	if p.pos >= len(p.src) {
		return errors.New("unterminated literal")
	}
	switch p.src[p.pos] {
	case '[':
		return p.list('[', ']', func() error { return p.value(depth + 1) })
	case '{':
		return p.list('{', '}', func() error { return p.property(depth + 1) })
	case '"', '\'', '`':
		s, err := p.str()
		if err != nil {
			return err
		}
		return p.writeString(s)
	}
	for _, c := range jsConstants {
		if strings.HasPrefix(p.rest(), c.js) {
			p.pos += len(c.js)
			p.out.WriteString(c.json)
			return nil
		}
	}
	return p.number()
}

// list converts a comma-separated run of items between delimiters, allowing a
// trailing comma.
func (p *literalParser) list(open, end byte, item func() error) error {
	p.pos++
	p.out.WriteByte(open)
	for first := true; !p.accept(end); first = false {
		if !first {
			p.out.WriteByte(',')
		}
		if err := item(); err != nil {
			return err
		}
		if p.accept(',') {
			continue
		}
		if !p.accept(end) {
			return fmt.Errorf("expected , or %c", end)
		}
		break
	}
	p.out.WriteByte(end)
	return nil
}

func (p *literalParser) property(depth int) error {
	p.skipSpace()
	key, err := p.key()
	if err != nil {
		return err
	}
	if err := p.writeString(key); err != nil {
		return err
	}
	if !p.accept(':') {
		return errors.New("expected : after a property name")
	}
	p.out.WriteByte(':')
	return p.value(depth)
}

func (p *literalParser) key() (string, error) {
	if strings.HasPrefix(p.rest(), `"`) || strings.HasPrefix(p.rest(), `'`) {
		return p.str()
	}
	if name := identifierRe.FindString(p.rest()); name != "" {
		p.pos += len(name)
		return name, nil
	}
	return p.numberText()
}

// str reads the string literal at the current position.
func (p *literalParser) str() (string, error) {
	quote := p.src[p.pos]
	raw, err := quotedBody(p.src[p.pos+1:], quote)
	if err != nil {
		return "", err
	}
	s, err := CookTemplate(raw)
	if err != nil {
		return "", err
	}
	p.pos += len(raw) + 2
	return s, nil
}

func (p *literalParser) writeString(s string) error {
	quoted, err := json.Marshal(s)
	if err != nil {
		return err
	}
	p.out.Write(quoted)
	return nil
}

func (p *literalParser) number() error {
	text, err := p.numberText()
	if err != nil {
		return err
	}
	p.out.WriteString(text)
	return nil
}

// numberText reads a number and spells it out plainly: minifiers write 3000 as
// 3e3 and 0.5 as .5, neither of which decodes into the catalog's fields.
func (p *literalParser) numberText() (string, error) {
	text := numberRe.FindString(p.rest())
	if text == "" {
		return "", errors.New("not a plain data literal")
	}
	v, err := strconv.ParseFloat(text, 64)
	if err != nil || math.IsInf(v, 0) {
		return "", fmt.Errorf("invalid number %q", text)
	}
	p.pos += len(text)
	return strconv.FormatFloat(v, 'f', -1, 64), nil
}

// quotedBody returns the raw text of a string literal up to (excluding) its
// closing quote. s starts just after the opening one. Substitutions (${...}) in
// template literals are rejected: the text must be plain.
func quotedBody(s string, quote byte) (string, error) {
	for i := 0; i < len(s); i++ {
		switch {
		case s[i] == '\\':
			i++ // the escaped character can't end the literal
		case s[i] == quote:
			return s[:i], nil
		case quote == '`' && strings.HasPrefix(s[i:], "${"):
			return "", errors.New("template literal contains a ${} substitution")
		}
	}
	return "", errors.New("unterminated string literal")
}
