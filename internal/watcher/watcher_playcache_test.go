package watcher

import (
	"context"
	"encoding/json"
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
	w.playCacheMu.Unlock()
	w.playCacheMu.Lock()
	w.savePlaysLocked()
	w.playCacheMu.Unlock()

	w2 := newCacheTestWatcher(t, cacheSvc, 0)
	w2.playCacheMu.Lock()
	defer w2.playCacheMu.Unlock()
	w2.ensurePlaysLocked()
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
	w.playCacheMu.Unlock()
	w.playCacheMu.Lock()
	w.savePlaysLocked()
	w.playCacheMu.Unlock()

	w2 := newCacheTestWatcher(t, cacheSvc, 2)
	w2.playCacheMu.Lock()
	defer w2.playCacheMu.Unlock()
	w2.ensurePlaysLocked()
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

	w.playCacheMu.Lock()
	defer w.playCacheMu.Unlock()
	w.ensurePlaysLocked()
	if w.playCache == nil || len(w.playCache) != 0 {
		t.Fatalf("expected a loaded, empty cache with no file, got %v", w.playCache)
	}
}

// Unusable files are empty caches: another schema version, or malformed JSON.
func TestPlayCache_UnusableFilesAreEmpty(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	w := newCacheTestWatcher(t, cache.NewService(), 0)
	for name, data := range map[string]any{
		"version":   playCacheFile{playCacheSchemaVersion + 1, []playCacheEntry{{FilePath: "/x", ModTime: 1}}},
		"malformed": "not a cache",
		"entries":   map[string]any{"schemaVersion": playCacheSchemaVersion, "entries": "not an array"},
	} {
		if err := w.cacheSvc.Save(playCacheFileName, data); err != nil {
			t.Fatal(err)
		}
		if got := w.readPlays(playCacheFileName); got == nil || len(got) != 0 {
			t.Errorf("%s: loaded %v", name, got)
		}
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

	files := make([]statsPath, len(paths))
	for i, p := range paths {
		files[i] = statsPath{p, 1}
	}
	out := w.parsePlays(context.Background(), files)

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
	w.playCacheMu.Unlock()

	rec, ok := w.cachedPlay(path, 555)
	if !ok {
		t.Fatal("expected a cache hit for matching modtime")
	}
	if rec.FilePath != path || rec.FileName != "hit Stats.csv" {
		t.Fatalf("reconstructed record wrong: %#v", rec)
	}
	if score, _ := rec.Stats["Score"].(float64); score != 321.0 {
		t.Fatalf("reconstructed Score = %v, want 321", rec.Stats["Score"])
	}
	if _, ok := w.cachedPlay(path, 999); ok {
		t.Fatal("stale modtime should be a miss")
	}
	if _, ok := w.cachedPlay(path, 0); ok {
		t.Fatal("zero modtime should be a miss")
	}
	if _, ok := w.cachedPlay("/nope", 555); ok {
		t.Fatal("unknown path should be a miss")
	}
}

func TestNonFiniteStatsDoNotBlockTheCache(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	dir := t.TempDir()
	const name = "Infinity - Challenge - 2025.09.09-16.57.00 Stats.csv"
	raw := "Score:,NaN\nScenario:,Infinity\nHit Count:,Inf\nMiss Count:,1\nHoriz Sens:,NaN\nSens Scale:,cm/360\n"
	if err := os.WriteFile(filepath.Join(dir, name), []byte(raw), 0o600); err != nil {
		t.Fatal(err)
	}
	cacheSvc := cache.NewService()
	w := trainingWatcher(dir, cacheSvc)
	if err := w.scanOnceContext(context.Background(), true); err != nil {
		t.Fatal(err)
	}
	recent := w.GetRecent(0)
	if len(recent) != 1 || recent[0].Stats["Scenario"] != "Infinity" {
		t.Fatalf("recent = %+v", recent)
	}
	for what, value := range map[string]any{"recent": recent, "scores": w.GetLastScores("Infinity", 1)} {
		if _, err := json.Marshal(value); err != nil {
			t.Errorf("%s cannot be sent: %v", what, err)
		}
	}
	if saved := trainingWatcher(dir, cacheSvc).readPlays(playCacheFileName); len(saved) != 1 {
		t.Fatalf("saved plays = %v, want the run", saved)
	}
}
