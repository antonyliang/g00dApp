package watcher

import (
	"context"
	"os"
	"path/filepath"
	"reflect"
	"testing"

	"g00dApp/internal/cache"
	"g00dApp/internal/effects"
	"g00dApp/internal/models"
)

// newCacheTestWatcher builds a watcher whose play cache is isolated to a throwaway
// HOME (so plays.json lands in a temp dir, never the developer's real ~/.g00dApp).
func newCacheTestWatcher(t *testing.T, cacheSvc *cache.Service, limit int) *Watcher {
	t.Helper()
	cfg := models.WatcherConfig{Path: t.TempDir(), ParseExistingLimit: limit}
	return New(context.Background(), effects.Discard(), cfg, cacheSvc)
}

// TestPlayCache_FlushReloadRoundTrip: entries flushed by one watcher are reloaded
// intact by a fresh watcher sharing the same on-disk cache (isolated HOME).
func TestPlayCache_FlushReloadRoundTrip(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	cacheSvc := cache.NewService()

	w := newCacheTestWatcher(t, cacheSvc, 0)
	seed := map[string]playCacheEntry{
		"/stats/a Stats.csv": {FilePath: "/stats/a Stats.csv", FileName: "a Stats.csv", Stats: map[string]any{"Score": 100.0}, ModTime: 111},
		"/stats/b Stats.csv": {FilePath: "/stats/b Stats.csv", FileName: "b Stats.csv", Stats: map[string]any{"Score": 200.0}, ModTime: 222},
	}
	w.playCacheMu.Lock()
	w.playCache = seed
	w.playCacheLoaded = true
	w.playCacheMu.Unlock()
	w.flushPlayCache()

	w2 := newCacheTestWatcher(t, cacheSvc, 0)
	w2.ensurePlayCacheLoaded()

	w2.playCacheMu.Lock()
	defer w2.playCacheMu.Unlock()
	if len(w2.playCache) != len(seed) {
		t.Fatalf("reloaded %d entries, want %d", len(w2.playCache), len(seed))
	}
	for path, want := range seed {
		got, ok := w2.playCache[path]
		if !ok {
			t.Fatalf("entry %q missing after reload", path)
		}
		if got.ModTime != want.ModTime || got.FileName != want.FileName {
			t.Fatalf("entry %q mismatch: got %#v want %#v", path, got, want)
		}
		if score, _ := got.Stats["Score"].(float64); score != want.Stats["Score"] {
			t.Fatalf("entry %q Score = %v, want %v", path, got.Stats["Score"], want.Stats["Score"])
		}
	}
}

// TestPlayCache_FlushPrunesToLimit: a configured parse limit bounds the persisted
// cache to the newest-N entries by modtime, matching the startup scan's bound.
func TestPlayCache_FlushPrunesToLimit(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	cacheSvc := cache.NewService()

	w := newCacheTestWatcher(t, cacheSvc, 2) // limit = 2
	w.playCacheMu.Lock()
	w.playCache = map[string]playCacheEntry{
		"/1": {FilePath: "/1", ModTime: 10},
		"/2": {FilePath: "/2", ModTime: 40},
		"/3": {FilePath: "/3", ModTime: 20},
		"/4": {FilePath: "/4", ModTime: 30},
	}
	w.playCacheLoaded = true
	w.playCacheMu.Unlock()
	w.flushPlayCache()

	w2 := newCacheTestWatcher(t, cacheSvc, 2)
	w2.ensurePlayCacheLoaded()

	w2.playCacheMu.Lock()
	defer w2.playCacheMu.Unlock()
	if len(w2.playCache) != 2 {
		t.Fatalf("pruned cache has %d entries, want 2", len(w2.playCache))
	}
	if _, ok := w2.playCache["/2"]; !ok {
		t.Fatal("newest entry /2 should survive pruning")
	}
	if _, ok := w2.playCache["/4"]; !ok {
		t.Fatal("second-newest entry /4 should survive pruning")
	}
}

// TestPlayCache_LoadMissingIsEmpty: with no plays.json present, loading yields an
// empty cache and does not error.
func TestPlayCache_LoadMissingIsEmpty(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	w := newCacheTestWatcher(t, cache.NewService(), 0)

	w.ensurePlayCacheLoaded()

	w.playCacheMu.Lock()
	defer w.playCacheMu.Unlock()
	if len(w.playCache) != 0 {
		t.Fatalf("expected empty cache with no file, got %d entries", len(w.playCache))
	}
	if !w.playCacheLoaded {
		t.Fatal("playCacheLoaded should be set after load attempt")
	}
}

// TestParseInParallel_MatchesSequential: the bounded worker pool fills every
// result slot in the correct position and produces records identical to a
// sequential parse. Run with -race, this also guards the concurrent parse against
// data races.
func TestParseInParallel_MatchesSequential(t *testing.T) {
	statsDir := statsTestdataDir(t)
	w := New(context.Background(), effects.Discard(), models.WatcherConfig{Path: statsDir}, nil)

	entries, err := os.ReadDir(statsDir)
	if err != nil {
		t.Fatalf("read testdata dir: %v", err)
	}
	var paths []string
	for _, e := range entries {
		if e.IsDir() || !isKovaaksStatsFile(e.Name()) {
			continue
		}
		paths = append(paths, filepath.Join(statsDir, e.Name()))
	}
	if len(paths) < 2 {
		t.Fatalf("need multiple stats files to exercise the pool, got %d", len(paths))
	}

	jobs := make([]parseJob, len(paths))
	for i, p := range paths {
		jobs[i] = parseJob{idx: i, path: p}
	}
	out := make([]*models.ScenarioRecord, len(paths))
	w.parseInParallel(jobs, out)

	for i, p := range paths {
		if out[i] == nil {
			t.Fatalf("slot %d (%s) not filled by the pool", i, p)
		}
		want, err := w.parseFile(p)
		if err != nil {
			t.Fatalf("sequential parseFile(%s): %v", p, err)
		}
		if out[i].FilePath != p {
			t.Fatalf("slot %d has wrong path %q, want %q", i, out[i].FilePath, p)
		}
		if !reflect.DeepEqual(out[i].Stats, want.Stats) {
			t.Fatalf("slot %d stats differ from sequential parse", i)
		}
	}
}

// TestPlayCacheHit_FreshVsStale: a matching modtime reconstructs a record without
// parsing; a differing (or zero) modtime is a miss.
func TestPlayCacheHit_FreshVsStale(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	w := newCacheTestWatcher(t, cache.NewService(), 0)

	const path = "/stats/hit Stats.csv"
	w.playCacheMu.Lock()
	w.playCache = map[string]playCacheEntry{
		path: {FilePath: path, FileName: "hit Stats.csv", Stats: map[string]any{"Score": 321.0}, ModTime: 555},
	}
	w.playCacheLoaded = true
	w.playCacheMu.Unlock()

	rec, ok := w.playCacheHit(path, 555)
	if !ok {
		t.Fatal("expected a cache hit for matching modtime")
	}
	if rec.FilePath != path || rec.FileName != "hit Stats.csv" {
		t.Fatalf("reconstructed record wrong: %#v", rec)
	}
	if score, _ := rec.Stats["Score"].(float64); score != 321.0 {
		t.Fatalf("reconstructed Score = %v, want 321", rec.Stats["Score"])
	}
	if len(rec.Events) != 0 {
		t.Fatal("reconstructed record should carry no events")
	}

	// Mutating the returned stats must not corrupt the cache (it is a clone).
	rec.Stats["Score"] = -1.0
	if again, _ := w.playCacheHit(path, 555); again.Stats["Score"].(float64) != 321.0 {
		t.Fatal("caller mutation leaked into the cache")
	}

	if _, ok := w.playCacheHit(path, 999); ok {
		t.Fatal("stale modtime should be a miss")
	}
	if _, ok := w.playCacheHit(path, 0); ok {
		t.Fatal("zero modtime should be a miss")
	}
	if _, ok := w.playCacheHit("/nope", 555); ok {
		t.Fatal("unknown path should be a miss")
	}
}
