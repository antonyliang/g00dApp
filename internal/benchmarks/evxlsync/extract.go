package evxlsync

import (
	"encoding/json"
	"errors"
	"fmt"
	"path"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"unicode/utf16"
	"unicode/utf8"
)

// ErrNoCatalog reports a script that doesn't embed the KovaaK's benchmark list.
var ErrNoCatalog = errors.New("benchmark list not found in script")

var (
	// catalogMarkerRe matches the start of a list of benchmarks, however the
	// bundler wrote it: a plain literal ([{benchmarkName:"...) or, as evxl.app
	// did until late 2026, JSON inside a JSON.parse(`...`) call.
	catalogMarkerRe = regexp.MustCompile("(?:JSON\\.parse\\(([`'\"]))?\\[\\{\\\\?[\"']?benchmarkName\\\\?[\"']?:")
	// htmlScriptRe matches root-relative and relative .js paths quoted in the
	// page HTML (script tags, modulepreload links and the inline import()
	// bootstrap). Absolute URLs to other hosts don't match.
	htmlScriptRe = regexp.MustCompile(`["']((?:\.\.?)?/[^"'\s]+?\.js)["']`)
	// relativeImportRe matches quoted ./ and ../ .js specifiers in a bundle
	// file: static imports, dynamic imports and Vite's preload dependency
	// lists all use this form.
	relativeImportRe = regexp.MustCompile("[\"'`](\\.\\.?/[^\"'`\\s]+?\\.js)[\"'`]")
)

// HTMLScriptPaths returns the distinct same-site .js paths referenced by an
// HTML page served from pagePath, resolved to root-relative paths, in order of
// first appearance. evxl.app has served both "/_app/..." and "./_app/..."
// forms.
func HTMLScriptPaths(html []byte, pagePath string) []string {
	dir := path.Dir(pagePath)
	return distinct(submatches(htmlScriptRe, html), func(spec string) string {
		if strings.HasPrefix(spec, "/") {
			return path.Clean(spec)
		}
		return path.Join(dir, spec)
	})
}

// RelativeImports returns the distinct ./ and ../ .js specifiers in src,
// resolved against fromPath (the URL path src was served from), in order of
// first appearance.
func RelativeImports(src []byte, fromPath string) []string {
	dir := path.Dir(fromPath)
	return distinct(submatches(relativeImportRe, src), func(spec string) string { return path.Join(dir, spec) })
}

// Unvisited returns the distinct candidates that are not in visited, in order.
func Unvisited(candidates []string, visited map[string]struct{}) []string {
	fresh := distinct(candidates, func(p string) string { return p })
	out := make([]string, 0, len(fresh))
	for _, p := range fresh {
		if _, ok := visited[p]; !ok {
			out = append(out, p)
		}
	}
	return out
}

// ExtractCatalog finds the KovaaK's benchmark list embedded in a bundle file and
// returns its entries with their raw JSON, categories unpacked. The error is
// ErrNoCatalog when the file has no such list: evxl.app also ships lists for
// other games, and summaries of each, which are passed over.
func ExtractCatalog(src []byte) ([]Entry, error) {
	var failures []error
	for _, m := range catalogMarkerRe.FindAllSubmatchIndex(src, -1) {
		entries, err := entriesAt(string(src[m[0]:]), m[2] >= 0)
		if err != nil {
			failures = append(failures, err)
			continue
		}
		if !slices.ContainsFunc(entries, hasKovaaksID) {
			continue
		}
		unpacked := make([]Entry, len(entries))
		for i, e := range entries {
			if unpacked[i], err = UnpackCategories(e); err != nil {
				return nil, err
			}
		}
		return unpacked, nil
	}
	if len(failures) > 0 {
		return nil, errors.Join(failures...)
	}
	return nil, ErrNoCatalog
}

// entriesAt reads the list at the start of src: a literal, or a JSON.parse call
// on a string literal.
func entriesAt(src string, isParseCall bool) ([]Entry, error) {
	if !isParseCall {
		data, err := LiteralToJSON(src)
		if err != nil {
			return nil, err
		}
		return ParseEntries(data)
	}
	body := strings.TrimPrefix(src, "JSON.parse(")
	raw, err := quotedBody(body[1:], body[0])
	if err != nil {
		return nil, err
	}
	cooked, err := CookTemplate(raw)
	if err != nil {
		return nil, err
	}
	return ParseEntries([]byte(cooked))
}

// hasKovaaksID reports whether a benchmark belongs to KovaaK's: only those carry
// the id that progress is looked up by.
func hasKovaaksID(e Entry) bool {
	var b struct {
		Difficulties []struct {
			ID int `json:"kovaaksBenchmarkId"`
		} `json:"difficulties"`
	}
	if err := json.Unmarshal(e.Raw, &b); err != nil {
		return false
	}
	for _, d := range b.Difficulties {
		if d.ID > 0 {
			return true
		}
	}
	return false
}

// simpleEscapes maps single-character escape sequences to their values.
var simpleEscapes = map[byte]string{
	'n': "\n", 't': "\t", 'r': "\r", 'b': "\b", 'f': "\f", 'v': "\v",
}

// CookTemplate converts the raw text of an untagged JavaScript template
// literal into its string value (the "cooked" value): escape sequences are
// decoded, line continuations removed and CR / CRLF normalised to LF.
func CookTemplate(raw string) (string, error) {
	var b strings.Builder
	pendingHigh := rune(-1) // a \u high surrogate waiting for its pair
	flushHigh := func() {
		if pendingHigh >= 0 {
			b.WriteRune(utf8.RuneError)
			pendingHigh = -1
		}
	}
	for i := 0; i < len(raw); {
		c := raw[i]
		if c == '\r' {
			flushHigh()
			b.WriteByte('\n')
			i += 1 + boolInt(strings.HasPrefix(raw[i+1:], "\n"))
			continue
		}
		if c != '\\' {
			flushHigh()
			r, size := utf8.DecodeRuneInString(raw[i:])
			b.WriteRune(r)
			i += size
			continue
		}
		if i+1 >= len(raw) {
			return "", errors.New("template literal ends with a lone backslash")
		}
		if raw[i+1] == 'u' {
			r, n, err := unicodeEscape(raw[i+2:])
			if err != nil {
				return "", fmt.Errorf("at offset %d: %w", i, err)
			}
			i += 2 + n
			switch {
			case utf16.IsSurrogate(r) && r < 0xDC00:
				flushHigh()
				pendingHigh = r
			case utf16.IsSurrogate(r) && pendingHigh >= 0:
				b.WriteRune(utf16.DecodeRune(pendingHigh, r))
				pendingHigh = -1
			default:
				flushHigh()
				b.WriteRune(r)
			}
			continue
		}
		flushHigh()
		value, n, err := otherEscape(raw[i+1:])
		if err != nil {
			return "", fmt.Errorf("at offset %d: %w", i, err)
		}
		b.WriteString(value)
		i += 1 + n
	}
	flushHigh()
	return b.String(), nil
}

// unicodeEscape decodes the part of a \u escape after the "u": either four hex
// digits or {hex}. It returns the code point (possibly a lone surrogate) and
// how many bytes of rest it consumed.
func unicodeEscape(rest string) (rune, int, error) {
	if strings.HasPrefix(rest, "{") {
		end := strings.IndexByte(rest, '}')
		if end < 2 {
			return 0, 0, errors.New(`malformed \u{...} escape`)
		}
		v, err := strconv.ParseUint(rest[1:end], 16, 32)
		if err != nil || v > utf8.MaxRune {
			return 0, 0, errors.New(`malformed \u{...} escape`)
		}
		return rune(v), end + 1, nil
	}
	v, err := hexValue(rest, 4)
	if err != nil {
		return 0, 0, fmt.Errorf(`malformed \u escape: %w`, err)
	}
	return rune(v), 4, nil
}

// otherEscape decodes every escape except \u. seq is the text after the
// backslash; it returns the cooked text and how many bytes of seq the escape
// spans.
func otherEscape(seq string) (string, int, error) {
	esc, rest := seq[0], seq[1:]
	if v, ok := simpleEscapes[esc]; ok {
		return v, 1, nil
	}
	switch {
	case esc == '\n':
		return "", 1, nil
	case esc == '\r':
		return "", 1 + boolInt(strings.HasPrefix(rest, "\n")), nil
	case esc == 'x':
		v, err := hexValue(rest, 2)
		if err != nil {
			return "", 0, fmt.Errorf(`malformed \x escape: %w`, err)
		}
		return string(rune(v)), 3, nil
	case esc == '0' && !(len(rest) > 0 && isDigit(rest[0])):
		return "\x00", 1, nil
	case isDigit(esc):
		return "", 0, fmt.Errorf(`octal escape \%c is not allowed in a template literal`, esc)
	}
	// Any other character, including \\ \` \$ \' \", stands for itself;
	// an escaped U+2028 / U+2029 is a line continuation like \<LF>.
	r, size := utf8.DecodeRuneInString(seq)
	if r == ' ' || r == ' ' {
		return "", size, nil
	}
	return string(r), size, nil
}

func hexValue(s string, digits int) (uint64, error) {
	if len(s) < digits {
		return 0, errors.New("too few hex digits")
	}
	return strconv.ParseUint(s[:digits], 16, 32)
}

func isDigit(c byte) bool { return c >= '0' && c <= '9' }

func boolInt(b bool) int {
	if b {
		return 1
	}
	return 0
}

func submatches(re *regexp.Regexp, src []byte) []string {
	matches := re.FindAllSubmatch(src, -1)
	out := make([]string, len(matches))
	for i, m := range matches {
		out[i] = string(m[1])
	}
	return out
}

// distinct maps items through normalize and drops repeats, keeping the first
// occurrence of each.
func distinct(items []string, normalize func(string) string) []string {
	seen := make(map[string]struct{}, len(items))
	out := make([]string, 0, len(items))
	for _, item := range items {
		n := normalize(item)
		if _, dup := seen[n]; dup {
			continue
		}
		seen[n] = struct{}{}
		out = append(out, n)
	}
	return out
}
