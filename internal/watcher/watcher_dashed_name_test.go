package watcher

import (
	"fmt"
	"os"
	"path/filepath"
	"testing"
)

// writeStatsFile writes a minimal but valid Kovaak's stats file (key-value
// section only) into dir.
func writeStatsFile(t *testing.T, dir, filename, scenario string, score float64) {
	t.Helper()
	content := fmt.Sprintf("Kills:,3\nScore:,%.1f\nScenario:,%s\n", score, scenario)
	if err := os.WriteFile(filepath.Join(dir, filename), []byte(content), 0o644); err != nil {
		t.Fatalf("write %s: %v", filename, err)
	}
}

// TestDashedScenarioName_CountsAndHistory guards the reported bug: a scenario
// whose name contains " - " (e.g. a difficulty suffix) must be counted and have
// its history retrieved under its FULL name, not a name truncated at the first
// " - ". Before the fix, ParseFilename truncated the name so GetPlayCounts and
// GetScenarioHistory keyed by "Popcorn Sparky" while the UI looked it up as
// "Popcorn Sparky - Easy", and the counts/sensitivity panels never updated.
func TestDashedScenarioName_CountsAndHistory(t *testing.T) {
	dir := t.TempDir()
	const full = "Popcorn Sparky - Easy"

	// Three plays of the dashed scenario, plus one of a plain-named scenario.
	writeStatsFile(t, dir, "Popcorn Sparky - Easy - Challenge - 2025.09.09-16.57.00 Stats.csv", full, 100)
	writeStatsFile(t, dir, "Popcorn Sparky - Easy - Challenge - 2025.09.09-17.00.00 Stats.csv", full, 110)
	writeStatsFile(t, dir, "Popcorn Sparky - Easy - Challenge - 2025.09.09-17.03.00 Stats.csv", full, 120)
	writeStatsFile(t, dir, "Air Tracking 180 - Challenge - 2025.09.09-18.00.00 Stats.csv", "Air Tracking 180", 100)

	w := newTestWatcher(t, dir)

	counts := w.GetPlayCounts()
	if got := counts[full]; got != 3 {
		t.Fatalf("GetPlayCounts()[%q] = %d, want 3 (keys: %v)", full, got, counts)
	}
	if _, truncated := counts["Popcorn Sparky"]; truncated {
		t.Fatalf("GetPlayCounts still keyed by truncated name %q", "Popcorn Sparky")
	}

	// History must resolve under the full name and agree with the count.
	recs := w.GetScenarioHistory(full)
	if len(recs) != 3 {
		t.Fatalf("GetScenarioHistory(%q) = %d records, want 3", full, len(recs))
	}

	// The truncated name must return nothing.
	if got := len(w.GetScenarioHistory("Popcorn Sparky")); got != 0 {
		t.Fatalf("GetScenarioHistory(%q) = %d records, want 0", "Popcorn Sparky", got)
	}
}
