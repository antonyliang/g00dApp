package util

import (
	"strings"
	"unicode"

	"golang.org/x/text/unicode/norm"
)

// NormalizeScenarioKey returns the key under which spellings of one scenario
// name meet: the KovaaK's API may say "ADAD Trance" where the stats filename
// says "✦ ADAD Trance". It mirrors normalizeScenarioKey in the frontend. A name
// without letters or digits has an empty key, which identifies no scenario.
func NormalizeScenarioKey(name string) string {
	text := strings.TrimLeftFunc(norm.NFC.String(name), func(r rune) bool {
		return !unicode.IsLetter(r) && !unicode.IsNumber(r)
	})
	return strings.ToLower(strings.Join(strings.Fields(text), " "))
}
