package watcher

import (
	"context"
	"fmt"
	"testing"

	"g00dApp/internal/cache"
)

func writeRuns(t *testing.T, dir string, count int) {
	t.Helper()
	for i := range count {
		name := fmt.Sprintf("Alpha - Challenge - 2025.09.09-%02d.%02d.%02d Stats.csv", i/3600, i/60%60, i%60)
		writeStatsFile(t, dir, name, "Alpha", float64(i))
	}
}

func TestZeroLimitKeepsEveryRunAcrossRestarts(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	const count = 620
	cacheSvc := cache.NewService()
	first := newCacheTestWatcher(t, cacheSvc, 0)
	dir := first.config().Path
	writeRuns(t, dir, count)
	if err := first.scanOnceContext(context.Background(), true); err != nil {
		t.Fatal(err)
	}
	if got := len(first.GetRecent(0)); got != count {
		t.Fatalf("kept %d of %d runs", got, count)
	}

	restarted := newCacheTestWatcher(t, cacheSvc, 0)
	restarted.ensurePlayCacheLoaded()
	if got := len(restarted.playCache); got != count {
		t.Fatalf("persisted %d of %d runs", got, count)
	}
	const live = "Alpha - Challenge - 2025.09.10-10.00.00 Stats.csv"
	writeStatsFile(t, dir, live, "Alpha", 1)
	first.processNewFileContext(context.Background(), dir+"/"+live)
	if got := first.GetRecent(0); len(got) != count+1 || got[0].FileName != live {
		t.Fatalf("live run: kept %d runs", len(got))
	}
}

func TestPositiveLimitKeepsTheNewestRuns(t *testing.T) {
	dir := t.TempDir()
	writeRuns(t, dir, 6)
	w := newTestWatcher(t, dir)
	w.cacheSvc = nil
	w.cfg.ParseExistingLimit = 3
	if err := w.scanOnceContext(context.Background(), true); err != nil {
		t.Fatal(err)
	}
	const live = "Alpha - Challenge - 2025.09.10-10.00.00 Stats.csv"
	writeStatsFile(t, dir, live, "Alpha", 99)
	w.processNewFileContext(context.Background(), dir+"/"+live)
	var scores []float64
	for _, rec := range w.GetRecent(0) {
		scores = append(scores, utilScore(rec.Stats["Score"]))
	}
	if fmt.Sprint(scores) != "[99 5 4]" {
		t.Fatalf("recent scores = %v, want the newest three", scores)
	}
}
