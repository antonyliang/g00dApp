// Package evxlsync keeps the embedded benchmark catalog in sync with the
// master list published on evxl.app.
//
// Everything in this package but fetch.go is pure: discovering script imports,
// extracting the catalog from a downloaded bundle, merging it with the local
// catalog and summarising the difference. fetch.go does the downloading; file
// I/O lives with the callers (cmd/sync-benchmarks and the benchmarks service).
package evxlsync

import (
	"bytes"
	"encoding/json"
	"fmt"
	"strconv"
	"strings"
)

// Entry is one benchmark of the catalog. Raw holds the entry's JSON exactly as
// it was read so that key order survives a sync; Name is its benchmarkName,
// which identifies the entry in both catalogs.
type Entry struct {
	Name string
	Raw  json.RawMessage
}

// ParseEntries decodes a JSON array of benchmarks into entries, keeping each
// element's raw JSON. Every element must have a unique, non-empty
// benchmarkName.
func ParseEntries(data []byte) ([]Entry, error) {
	return parseNamed(data, "benchmarkName")
}

// parseNamed decodes a JSON array of objects, naming each element by the
// string value of key. Names must be non-empty and unique.
func parseNamed(data []byte, key string) ([]Entry, error) {
	var raws []json.RawMessage
	if err := json.Unmarshal(data, &raws); err != nil {
		return nil, fmt.Errorf("decode list: %w", err)
	}
	entries := make([]Entry, 0, len(raws))
	seen := make(map[string]struct{}, len(raws))
	for i, raw := range raws {
		var head map[string]json.RawMessage
		if err := json.Unmarshal(raw, &head); err != nil {
			return nil, fmt.Errorf("element #%d: %w", i, err)
		}
		var name string
		if err := json.Unmarshal(head[key], &name); err != nil || name == "" {
			return nil, fmt.Errorf("element #%d has no %s", i, key)
		}
		if _, dup := seen[name]; dup {
			return nil, fmt.Errorf("duplicate %s %q", key, name)
		}
		seen[name] = struct{}{}
		entries = append(entries, Entry{Name: name, Raw: raw})
	}
	return entries, nil
}

// canonical renders one JSON value in Format's layout at the top level, so
// two values compare equal exactly when they would be written identically.
func canonical(raw json.RawMessage) (string, error) {
	var buf bytes.Buffer
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.UseNumber()
	if err := writeValue(&buf, dec, 0); err != nil {
		return "", err
	}
	return buf.String(), nil
}

// Format renders entries as a JSON array laid out exactly like Python's
// json.dump(obj, indent=4, ensure_ascii=False), which is how
// benchmarks_data.json has always been written: 4-space indentation, ": "
// after keys, empty containers as [] / {}, non-ASCII and <>& left literal.
// Key order and number literals are preserved; no trailing newline is added.
func Format(entries []Entry) ([]byte, error) {
	if len(entries) == 0 {
		return []byte("[]"), nil
	}
	var buf bytes.Buffer
	buf.WriteString("[\n")
	for i, e := range entries {
		if i > 0 {
			buf.WriteString(",\n")
		}
		buf.WriteString(indentUnit)
		dec := json.NewDecoder(bytes.NewReader(e.Raw))
		dec.UseNumber()
		if err := writeValue(&buf, dec, 1); err != nil {
			return nil, fmt.Errorf("format %q: %w", e.Name, err)
		}
	}
	buf.WriteString("\n]")
	return buf.Bytes(), nil
}

const indentUnit = "    "

// writeValue streams one JSON value from dec into buf at the given depth.
func writeValue(buf *bytes.Buffer, dec *json.Decoder, depth int) error {
	tok, err := dec.Token()
	if err != nil {
		return err
	}
	switch t := tok.(type) {
	case json.Delim:
		return writeContainer(buf, dec, t, depth)
	case string:
		buf.WriteString(quotePython(t))
	case json.Number:
		buf.WriteString(t.String())
	case bool:
		buf.WriteString(strconv.FormatBool(t))
	case nil:
		buf.WriteString("null")
	default:
		return fmt.Errorf("unexpected token %v", tok)
	}
	return nil
}

func writeContainer(buf *bytes.Buffer, dec *json.Decoder, open json.Delim, depth int) error {
	closeDelim := map[json.Delim]string{'[': "]", '{': "}"}[open]
	if closeDelim == "" {
		return fmt.Errorf("unexpected delimiter %v", open)
	}
	if !dec.More() {
		if _, err := dec.Token(); err != nil {
			return err
		}
		buf.WriteString(open.String() + closeDelim)
		return nil
	}
	inner := strings.Repeat(indentUnit, depth+1)
	buf.WriteString(open.String() + "\n")
	for first := true; dec.More(); first = false {
		if !first {
			buf.WriteString(",\n")
		}
		buf.WriteString(inner)
		if open == '{' {
			key, err := dec.Token()
			if err != nil {
				return err
			}
			buf.WriteString(quotePython(key.(string)) + ": ")
		}
		if err := writeValue(buf, dec, depth+1); err != nil {
			return err
		}
	}
	if _, err := dec.Token(); err != nil {
		return err
	}
	buf.WriteString("\n" + strings.Repeat(indentUnit, depth) + closeDelim)
	return nil
}

// pythonEscapes mirrors json.encoder.ESCAPE_DCT for ensure_ascii=False.
var pythonEscapes = map[rune]string{
	'"':  `\"`,
	'\\': `\\`,
	'\b': `\b`,
	'\f': `\f`,
	'\n': `\n`,
	'\r': `\r`,
	'\t': `\t`,
}

// quotePython encodes s as a JSON string the way Python does with
// ensure_ascii=False: only quotes, backslashes and control characters are
// escaped.
func quotePython(s string) string {
	var b strings.Builder
	b.WriteByte('"')
	for _, r := range s {
		if esc, ok := pythonEscapes[r]; ok {
			b.WriteString(esc)
		} else if r < 0x20 {
			fmt.Fprintf(&b, `\u%04x`, r)
		} else {
			b.WriteRune(r)
		}
	}
	b.WriteByte('"')
	return b.String()
}
