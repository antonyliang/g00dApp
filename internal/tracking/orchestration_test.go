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
}

// newHarness builds the real service over throwaway folders, with only the
// Wails runtime replaced.
func newHarness(t *testing.T) harness {
	t.Helper()
	t.Setenv("HOME", t.TempDir())
	t.Setenv(constants.EnvStatsDirVar, "")
	events := &eventLog{}
	fx := effects.Discard()
	fx.Emit = events.emit
	settingsSvc, cacheSvc := settings.NewService(), cache.NewService()
	svc := NewService(context.Background(), fx, settingsSvc, benchmarks.NewService(settingsSvc, cacheSvc), cacheSvc)
	t.Cleanup(func() {
		if err := svc.StopWatcher(); err != nil {
			t.Error(err)
		}
	})
	return harness{Service: svc, events: events}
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

func TestStartWatcherSavesAnExplicitFolderAndReusesIt(t *testing.T) {
	h := newHarness(t)
	alpha := runName("Alpha", 0)
	dir := statsDir(t, alpha)
	if err := h.StartWatcher(dir); err != nil {
		t.Fatal(err)
	}
	if !h.IsWatcherRunning() || h.settingsSvc.Get().StatsDir != dir || !slices.Equal(h.recentNames(), []string{alpha}) {
		t.Fatalf("running=%v dir=%q recent=%v", h.IsWatcherRunning(), h.settingsSvc.Get().StatsDir, h.recentNames())
	}
	if err := h.StopWatcher(); err != nil {
		t.Fatal(err)
	}
	if h.IsWatcherRunning() {
		t.Fatal("watcher still running after Stop")
	}
	if err := h.StartWatcher(""); err != nil {
		t.Fatal(err)
	}
	if !h.IsWatcherRunning() || !slices.Equal(h.recentNames(), []string{alpha}) {
		t.Fatalf("stored folder not used: recent=%v", h.recentNames())
	}
}

func TestStartWatcherReportsAFailedSave(t *testing.T) {
	h := newHarness(t)
	blockConfigDir(t)
	if err := h.StartWatcher(statsDir(t)); err == nil {
		t.Fatal("expected a persistence error")
	}
	if h.IsWatcherRunning() {
		t.Fatal("watcher started on a folder that was not saved")
	}
}

// blockConfigDir makes every later settings save fail.
func blockConfigDir(t *testing.T) {
	t.Helper()
	dir, err := settings.GetConfigDir()
	if err != nil {
		t.Fatal(err)
	}
	if err := os.RemoveAll(dir); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(dir, []byte("blocked"), 0o600); err != nil {
		t.Fatal(err)
	}
}

func TestStatsFolderChangeSwitchesARunningWatcher(t *testing.T) {
	h := newHarness(t)
	beta := runName("Beta", 0)
	if err := h.StartWatcher(statsDir(t, runName("Alpha", 0))); err != nil {
		t.Fatal(err)
	}
	next := statsDir(t, beta)
	h.update(t, func(s *models.Settings) { s.StatsDir = next })
	if !h.IsWatcherRunning() || !slices.Equal(h.recentNames(), []string{beta}) {
		t.Fatalf("running=%v recent=%v, want only the new folder's run", h.IsWatcherRunning(), h.recentNames())
	}
}

func TestStartupLimitChangeRescansWithTheNewLimit(t *testing.T) {
	h := newHarness(t)
	if err := h.StartWatcher(statsDir(t, runName("Alpha", 0), runName("Alpha", 1), runName("Alpha", 2))); err != nil {
		t.Fatal(err)
	}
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
	h := newHarness(t)
	if err := h.StartWatcher(statsDir(t, runName("Alpha", 0))); err != nil {
		t.Fatal(err)
	}
	h.update(t, func(s *models.Settings) {
		s.Theme = "light"
	})
	if got := h.events.count(constants.EventWatcherStarted); got != 1 || !h.IsWatcherRunning() {
		t.Fatalf("watcher started %d times, running=%v", got, h.IsWatcherRunning())
	}
}

func TestSettingsChangeLeavesAStoppedWatcherStopped(t *testing.T) {
	h := newHarness(t)
	beta := runName("Beta", 0)
	next := statsDir(t, beta)
	h.update(t, func(s *models.Settings) { s.StatsDir = next })
	if h.IsWatcherRunning() {
		t.Fatal("changing the folder started a stopped watcher")
	}
	if err := h.StartWatcher(""); err != nil {
		t.Fatal(err)
	}
	if got := h.recentNames(); !slices.Equal(got, []string{beta}) {
		t.Fatalf("recent=%v, want the folder chosen while stopped", got)
	}
}
