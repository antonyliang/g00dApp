package watcher

import (
	"context"
	"os"
	"path/filepath"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"g00dApp/internal/cache"
	"g00dApp/internal/models"
)

func countedWatcher(t *testing.T, dir string, limit int) (*Watcher, *atomic.Int32) {
	t.Helper()
	w := trainingWatcher(dir, cache.NewService())
	w.cfg.ParseExistingLimit = limit
	calls := new(atomic.Int32)
	w.parseFile = func(path string) (models.ScenarioRecord, error) { calls.Add(1); return parseFile(path) }
	return w, calls
}

func TestHistoryReusesPlaysAcrossRestarts(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	dir := t.TempDir()
	writeRuns(t, dir, 12)
	for launch, want := range []int32{12, 0, 0} {
		w, calls := countedWatcher(t, dir, []int{3, 3, 7}[launch])
		if err := w.scanOnceContext(context.Background(), true); err != nil {
			t.Fatal(err)
		}
		if len(w.GetRecent(0)) != w.cfg.ParseExistingLimit {
			t.Fatal("recent limit ignored")
		}
		if got := w.GetLastScores("Alpha", 2); len(got) != 2 || got[0].Score != 11 {
			t.Fatalf("scores %+v", got)
		}
		if got := w.GetScenarioHistory("Alpha"); len(got) != 12 {
			t.Fatal(len(got))
		}
		if n, _, _ := totals(t, w); n != 12 {
			t.Fatal(n)
		}
		if got := calls.Load(); got != want {
			t.Fatalf("launch %d parsed %d, want %d", launch, got, want)
		}
	}
}

func TestHistoryRefreshAndClear(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	dir := t.TempDir()
	writeRuns(t, dir, 4)
	w, _ := countedWatcher(t, dir, 1)
	h := w.GetScenarioHistory("Alpha")
	if err := os.Remove(h[1].FilePath); err != nil {
		t.Fatal(err)
	}
	writeStatsFile(t, dir, h[0].FileName, "Alpha", 99)
	now := time.Now().Add(time.Hour)
	if err := os.Chtimes(h[0].FilePath, now, now); err != nil {
		t.Fatal(err)
	}
	writeLifecycleStats(t, dir, "Alpha", "100")
	w, calls := countedWatcher(t, dir, 1)
	scores := w.GetLastScores("Alpha", 2)
	if len(scores) != 2 || scores[0].Score != 100 || scores[1].Score != 99 {
		t.Fatal(scores)
	}
	if len(w.GetScenarioHistory("Alpha")) != 4 || calls.Load() != 2 {
		t.Fatalf("expected two new or changed files, parsed %d", calls.Load())
	}
	if err := w.cacheSvc.ClearAll(); err != nil {
		t.Fatal(err)
	}
	if len(w.GetScenarioHistory("Alpha")) != 4 || calls.Load() != 6 {
		t.Fatal("clear did not invalidate history")
	}
}

func TestOverlappingHistoryAndTotals(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	dir := t.TempDir()
	writeRuns(t, dir, 80)
	w, calls := countedWatcher(t, dir, 1)
	var wg sync.WaitGroup
	for range 4 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if len(w.GetScenarioHistory("Alpha")) != 80 {
				t.Error("missing history")
			}
		}()
	}
	if n, _, _ := totals(t, w); n != 80 {
		t.Fatal(n)
	}
	wg.Wait()
	if calls.Load() != 80 {
		t.Fatalf("parsed %d files", calls.Load())
	}
}

func TestHistoryKeyAndMalformedCache(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	dir := t.TempDir()
	key := historyFile(dir, "A/B")
	if key == historyFile(dir, "A") || key == historyFile(dir+"1", "A/B") || filepath.Dir(key) != "history" {
		t.Fatal(key)
	}
	writeRuns(t, dir, 2)
	w, calls := countedWatcher(t, dir, 1)
	if err := w.cacheSvc.Save(historyFile(dir, "Alpha"), "invalid"); err != nil {
		t.Fatal(err)
	}
	if len(w.GetScenarioHistory("Alpha")) != 2 || calls.Load() != 2 {
		t.Fatal("did not recover malformed history")
	}
}

func TestHistoryRetainsEventTimingAcrossRestart(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	dir := t.TempDir()
	path := filepath.Join(dir, "Alpha - Challenge - 2025.09.09-16.57.00 Stats.csv")
	if err := os.WriteFile(path, []byte("Kill #,Timestamp\n1,16:56:15\n\nScore:,100\nScenario:,Alpha\nPause Duration:,5\n"), 0600); err != nil {
		t.Fatal(err)
	}
	w, _ := countedWatcher(t, dir, 1)
	w.GetScenarioHistory("Alpha")
	restart, calls := countedWatcher(t, dir, 1)
	if n, sec, _ := totals(t, restart); n != 1 || sec != 40 || calls.Load() != 0 {
		t.Fatalf("runs=%d time=%v calls=%d", n, sec, calls.Load())
	}
}
