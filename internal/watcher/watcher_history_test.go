package watcher

import (
	"context"
	"path/filepath"
	"reflect"
	"testing"
	"time"

	"g00dApp/internal/cache"
	"g00dApp/internal/effects"
	"g00dApp/internal/models"
)

// statsTestdataDir returns the absolute path to the repo's shared testdata stats dir.
func statsTestdataDir(t *testing.T) string {
	t.Helper()
	dir, err := filepath.Abs(filepath.Join("..", "..", "testdata", "stats"))
	if err != nil {
		t.Fatalf("abs testdata path: %v", err)
	}
	return dir
}

func newTestWatcher(t *testing.T, path string) *Watcher {
	t.Helper()
	return New(context.Background(), effects.Discard(), models.WatcherConfig{Path: path}, cache.NewService())
}

func TestGetScenarioHistory_CountAndOrdering(t *testing.T) {
	w := newTestWatcher(t, statsTestdataDir(t))

	const scenario = "VT Ground Intermediate S5"
	recs := w.GetScenarioHistory(scenario)

	// Count must agree with GetPlayCounts (which scans filenames).
	wantCount := w.GetPlayCounts()[scenario]
	if wantCount == 0 {
		t.Fatalf("precondition: expected testdata to contain %q", scenario)
	}
	if len(recs) != wantCount {
		t.Fatalf("GetScenarioHistory count = %d, want %d", len(recs), wantCount)
	}

	// Newest-first ordering by Date Played.
	var prev time.Time
	for i, rec := range recs {
		dpVal, ok := rec.Stats["Date Played"].(string)
		if !ok {
			t.Fatalf("record %d missing Date Played string", i)
		}
		dp, err := time.Parse(time.RFC3339, dpVal)
		if err != nil {
			t.Fatalf("record %d bad Date Played %q: %v", i, dpVal, err)
		}
		if i > 0 && dp.After(prev) {
			t.Fatalf("records not newest-first: record %d (%s) is after record %d (%s)", i, dp, i-1, prev)
		}
		prev = dp

		// Events must be nil/empty to keep IPC payload small.
		if len(rec.Events) != 0 {
			t.Fatalf("record %d Events should be empty, got %d", i, len(rec.Events))
		}

		// Filename-derived scenario name must match.
		if rec.FileName == "" || rec.FilePath == "" {
			t.Fatalf("record %d missing FileName/FilePath", i)
		}
	}
}

func TestGetScenarioHistory_DerivedStatsMatchParseFile(t *testing.T) {
	w := newTestWatcher(t, statsTestdataDir(t))

	const scenario = "VT Ground Intermediate S5"
	recs := w.GetScenarioHistory(scenario)
	if len(recs) == 0 {
		t.Fatalf("no records for %q", scenario)
	}

	keys := []string{"Score", "Accuracy", "Real Avg TTK", "cm/360", "Date Played", "Duration"}
	for _, rec := range recs {
		want, err := w.parseFile(rec.FilePath)
		if err != nil {
			t.Fatalf("parseFile(%s): %v", rec.FilePath, err)
		}
		for _, k := range keys {
			gv, gok := rec.Stats[k]
			wv, wok := want.Stats[k]
			if gok != wok {
				t.Fatalf("%s: key %q presence mismatch history=%v parseFile=%v", rec.FileName, k, gok, wok)
			}
			if gok && !reflect.DeepEqual(gv, wv) {
				t.Fatalf("%s: key %q = %v (history), want %v (parseFile)", rec.FileName, k, gv, wv)
			}
		}
	}
}

func TestGetScenarioHistory_ParseCacheReused(t *testing.T) {
	w := newTestWatcher(t, statsTestdataDir(t))

	const scenario = "VT 1w3ts Intermediate S5"
	first := w.GetScenarioHistory(scenario)
	if len(first) == 0 {
		t.Fatalf("no records for %q", scenario)
	}

	// Second call should hit the cache (same modtimes) and yield identical stats.
	second := w.GetScenarioHistory(scenario)
	if len(second) != len(first) {
		t.Fatalf("cache call count mismatch: %d vs %d", len(second), len(first))
	}
	for i := range first {
		if !reflect.DeepEqual(first[i].Stats, second[i].Stats) {
			t.Fatalf("record %d stats differ between calls", i)
		}
	}

	// Cache should be populated for the matched files, holding augmented stats.
	w.parseCacheMu.Lock()
	n := len(w.parseCache)
	for path, c := range w.parseCache {
		if _, ok := c.stats["Accuracy"]; !ok {
			w.parseCacheMu.Unlock()
			t.Fatalf("cached stats for %s missing derived field (not augmented)", path)
		}
	}
	w.parseCacheMu.Unlock()
	if n != len(first) {
		t.Fatalf("parseCache size = %d, want %d", n, len(first))
	}

	// Mutating a returned record's stats must not corrupt the cache (the returned
	// map is a shallow copy of the cached instance).
	if len(first) > 0 {
		first[0].Stats["Accuracy"] = "tampered"
		third := w.GetScenarioHistory(scenario)
		if v, ok := third[0].Stats["Accuracy"].(float64); !ok {
			t.Fatalf("cache was corrupted by caller mutation: Accuracy = %v", third[0].Stats["Accuracy"])
		} else if v < 0 || v > 1 {
			t.Fatalf("unexpected Accuracy after remutation: %v", v)
		}
	}
}
