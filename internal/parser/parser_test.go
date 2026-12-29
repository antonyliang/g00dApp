package parser

import (
	"testing"
	"time"
)

func TestParseFilename(t *testing.T) {
	wantTime := time.Date(2025, 9, 9, 16, 57, 0, 0, time.Local)

	cases := []struct {
		name     string
		filename string
		wantName string
	}{
		{
			name:     "simple name",
			filename: "Air Tracking 180 - Challenge - 2025.09.09-16.57.00 Stats.csv",
			wantName: "Air Tracking 180",
		},
		{
			// Regression: names containing " - " must be kept whole, not
			// truncated at the first " - ". A truncated name diverges from the
			// CSV "Scenario" field, so on-disk play-count / history lookups miss
			// and the Scenarios/Sessions tabs fall back to the bounded store.
			name:     "name with difficulty suffix",
			filename: "Popcorn Sparky - Easy - Challenge - 2025.09.09-16.57.00 Stats.csv",
			wantName: "Popcorn Sparky - Easy",
		},
		{
			name:     "name with multiple dashes",
			filename: "1w6ts - reload - Challenge - 2025.09.09-16.57.00 Stats.csv",
			wantName: "1w6ts - reload",
		},
		{
			name:     "name literally containing the mode word",
			filename: "Foo - Challenge - Challenge - 2025.09.09-16.57.00 Stats.csv",
			wantName: "Foo - Challenge",
		},
		{
			name:     "unicode name",
			filename: "✦ ADAD Trance - Challenge - 2025.09.09-16.57.00 Stats.csv",
			wantName: "✦ ADAD Trance",
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got, err := ParseFilename(tc.filename)
			if err != nil {
				t.Fatalf("ParseFilename(%q) returned error: %v", tc.filename, err)
			}
			if got.ScenarioName != tc.wantName {
				t.Errorf("ScenarioName = %q, want %q", got.ScenarioName, tc.wantName)
			}
			if !got.DatePlayed.Equal(wantTime) {
				t.Errorf("DatePlayed = %v, want %v", got.DatePlayed, wantTime)
			}
		})
	}
}

func TestParseFilenameRejectsMalformed(t *testing.T) {
	bad := []string{
		"not a stats file.txt",
		"NoMode - 2025.09.09-16.57.00 Stats.csv",               // missing the " - <mode> - " segment
		"Missing Suffix - Challenge - 2025.09.09-16.57.00.csv", // no " Stats.csv"
		"",
	}
	for _, f := range bad {
		if _, err := ParseFilename(f); err == nil {
			t.Errorf("ParseFilename(%q) = nil error, want error", f)
		}
	}
}
