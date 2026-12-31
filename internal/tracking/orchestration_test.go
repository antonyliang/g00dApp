package tracking

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"sync"
	"testing"

	"g00dApp/internal/benchmarks"
	"g00dApp/internal/cache"
	"g00dApp/internal/constants"
	"g00dApp/internal/effects"
	"g00dApp/internal/models"
	"g00dApp/internal/settings"
)

// eventLog records emitted event names; the watcher emits from its own goroutine.
type eventLog struct {
	mu    sync.Mutex
	names []string
}

func (l *eventLog) emit(name string, _ ...any) {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.names = append(l.names, name)
}

func (l *eventLog) count(name string) int {
	l.mu.Lock()
	defer l.mu.Unlock()
	return len(slices.DeleteFunc(slices.Clone(l.names), func(n string) bool { return n != name }))
}

type harness struct {
	*Service
	events *eventLog
	cache  *cache.Service
}

// newHarness builds the real service over throwaway folders, with only the
// Wails runtime replaced. dir is the stats folder saved before the app starts.
func newHarness(t *testing.T, dir string) harness {
	t.Helper()
	t.Setenv("HOME", t.TempDir())
	t.Setenv(constants.EnvStatsDirVar, "")
	events := &eventLog{}
	fx := effects.Discard()
	fx.Emit = events.emit
	settingsSvc, cacheSvc := settings.NewService(), cache.NewService()
	saved := settingsSvc.Get()
	saved.StatsDir, saved.SteamIDOverride = dir, "76561198000000000"
	if err := settingsSvc.UpdateConfig(saved); err != nil {
		t.Fatal(err)
	}
	svc := NewService(context.Background(), fx, settingsSvc, benchmarks.NewService(settingsSvc, cacheSvc), cacheSvc)
	t.Cleanup(svc.watcher.Stop)
	return harness{Service: svc, events: events, cache: cacheSvc}
}

// update applies a change to the current settings the way the settings page does.
func (h harness) update(t *testing.T, change func(*models.Settings)) {
	t.Helper()
	next := h.settingsSvc.Get()
	change(&next)
	if err := h.UpdateSettings(next); err != nil {
		t.Fatal(err)
	}
}

func (h harness) recentNames() []string {
	var names []string
	for _, rec := range h.GetRecent(0) {
		names = append(names, rec.FileName)
	}
	return names
}

func runName(scenario string, second int) string {
	return fmt.Sprintf("%s - Challenge - 2025.09.09-16.57.%02d Stats.csv", scenario, second)
}

func statsDir(t *testing.T, names ...string) string {
	t.Helper()
	dir := t.TempDir()
	for _, name := range names {
		if err := os.WriteFile(filepath.Join(dir, name), []byte("Score:,10\nScenario:,Alpha\n"), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	return dir
}

func TestStartWatcherScansTheSavedFolder(t *testing.T) {
	alpha := runName("Alpha", 0)
	h := newHarness(t, statsDir(t, alpha))
	if got := h.recentNames(); len(got) != 0 {
		t.Fatalf("scanned before the start: %v", got)
	}
	h.StartWatcher()
	if got := h.recentNames(); !slices.Equal(got, []string{alpha}) {
		t.Fatalf("recent=%v, want the saved folder's run", got)
	}
}

func TestStatsFolderChangeSwitchesARunningWatcher(t *testing.T) {
	h := newHarness(t, statsDir(t, runName("Alpha", 0)))
	beta := runName("Beta", 0)
	h.StartWatcher()
	next := statsDir(t, beta)
	h.update(t, func(s *models.Settings) { s.StatsDir = next })
	if got := h.recentNames(); !slices.Equal(got, []string{beta}) {
		t.Fatalf("recent=%v, want only the new folder's run", got)
	}
}

func TestStartupLimitChangeRescansWithTheNewLimit(t *testing.T) {
	h := newHarness(t, statsDir(t, runName("Alpha", 0), runName("Alpha", 1), runName("Alpha", 2)))
	h.StartWatcher()
	h.update(t, func(s *models.Settings) { s.MaxExistingOnStart = 1 })
	if got := h.recentNames(); !slices.Equal(got, []string{runName("Alpha", 2)}) {
		t.Fatalf("limit 1: recent=%v", got)
	}
	h.update(t, func(s *models.Settings) { s.MaxExistingOnStart = 0 })
	if got := h.recentNames(); len(got) != 3 {
		t.Fatalf("unlimited: recent=%v", got)
	}
}

func TestUnrelatedSettingsDoNotRestartTheWatcher(t *testing.T) {
	h := newHarness(t, statsDir(t, runName("Alpha", 0)))
	h.StartWatcher()
	h.update(t, func(s *models.Settings) {
		s.SessionGapMinutes = 31
	})
	if got := h.events.count(constants.EventWatcherStarted); got != 1 {
		t.Fatalf("watcher started %d times", got)
	}
}

// saveProgress puts one benchmark's progress on disk, as an earlier session would.
func (h harness) saveProgress(t *testing.T) {
	t.Helper()
	progress := map[int]models.BenchmarkProgress{1: {BenchmarkProgress: 50}}
	if err := h.cache.Save(constants.BenchmarksCacheFileName, progress); err != nil {
		t.Fatal(err)
	}
}

// hasProgress reports whether progress is cached, in memory and on disk.
func (h harness) hasProgress() (memory, disk bool) {
	_, memory = h.benchmarks.GetCachedBenchmarkProgress(1)
	return memory, h.cache.Load(constants.BenchmarksCacheFileName, new(any)) == nil
}

func TestProgressIsDroppedOnlyWithItsSteamID(t *testing.T) {
	for _, tc := range []struct {
		name   string
		change func(*testing.T, harness)
		keep   bool
	}{
		{"new ID", func(t *testing.T, h harness) {
			h.update(t, func(s *models.Settings) { s.SteamIDOverride = "76561198000000001" })
		}, false},
		{"reset configuration", func(t *testing.T, h harness) {
			if err := h.ResetSettings(settings.Default(), settings.ResetSelection{Config: true}); err != nil {
				t.Fatal(err)
			}
		}, false},
		{"reset favorites and notes", func(t *testing.T, h harness) {
			if err := h.ResetSettings(settings.Default(), settings.ResetSelection{Favorites: true, ScenarioNotes: true}); err != nil {
				t.Fatal(err)
			}
		}, true},
		{"other settings", func(t *testing.T, h harness) {
			next := statsDir(t)
			h.update(t, func(s *models.Settings) { s.SessionGapMinutes, s.StatsDir, s.MaxExistingOnStart = 31, next, 3 })
		}, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			h := newHarness(t, statsDir(t))
			h.saveProgress(t)
			if memory, disk := h.hasProgress(); !memory || !disk {
				t.Fatal("no progress to begin with")
			}
			tc.change(t, h)
			if memory, disk := h.hasProgress(); memory != tc.keep || disk != tc.keep {
				t.Fatalf("progress in memory=%v on disk=%v, want both %v", memory, disk, tc.keep)
			}
		})
	}
}
