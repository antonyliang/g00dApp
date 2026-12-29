package util

import "testing"

func TestNormalizeScenarioKey(t *testing.T) {
	for _, tc := range []struct{ name, input, want string }{
		{"plain", "ADAD Trance", "adad trance"},
		{"decorative prefix", "✦ ADAD Trance", "adad trance"},
		{"several leading symbols", " ★-[ ADAD Trance", "adad trance"},
		{"inner and outer whitespace", "  ADAD \t\u00a0 Trance ", "adad trance"},
		{"symbols after the first letter stay", "Popcorn - Easy ✦", "popcorn - easy ✦"},
		{"leading digit", "✦ 1w4ts", "1w4ts"},
		{"non-Latin letters", "✦ 玩家 Ärger", "玩家 ärger"},
		{"decomposed accent", "Cafe\u0301", "caf\u00e9"},
		{"symbols only", "✦ --", ""},
		{"empty", "", ""},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if got := NormalizeScenarioKey(tc.input); got != tc.want {
				t.Fatalf("NormalizeScenarioKey(%q) = %q, want %q", tc.input, got, tc.want)
			}
		})
	}
}
