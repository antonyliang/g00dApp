package parser

import (
	"bytes"

	"golang.org/x/text/encoding"
	"golang.org/x/text/encoding/unicode"
	"golang.org/x/text/transform"
)

// decodeText returns data as UTF-8. A byte order mark names the encoding; without
// one, many NUL bytes near the start mean UTF-16, else it is already UTF-8.
func decodeText(data []byte) (string, error) {
	fallback := encoding.Nop.NewDecoder().Transformer
	head := data[:min(len(data), 512)]
	if nuls := bytes.Count(head, []byte{0}); nuls > len(head)/8 {
		order := unicode.BigEndian
		if odd := countOddNULs(head); odd > nuls-odd {
			order = unicode.LittleEndian
		}
		fallback = unicode.UTF16(order, unicode.IgnoreBOM).NewDecoder().Transformer
	}
	out, _, err := transform.Bytes(unicode.BOMOverride(fallback), data)
	return string(out), err
}

func countOddNULs(data []byte) int {
	count := 0
	for i := 1; i < len(data); i += 2 {
		if data[i] == 0 {
			count++
		}
	}
	return count
}
