package tracking

import (
	"context"
	"os"
	"path/filepath"
	"reflect"
	"testing"
	"time"

	"g00dApp/internal/constants"
	"g00dApp/internal/effects"
	"g00dApp/internal/models"
	"g00dApp/internal/settings"
	"g00dApp/internal/watcher"
)

func TestWatcherConfigProjection(t *testing.T) {
	input := models.Settings{StatsDir: "unresolved", MaxExistingOnStart: 0}
	got := watcherConfig(input, "resolved")
	want := models.WatcherConfig{Path: "resolved", DebounceDelay: time.Duration(constants.DefaultDebounceDelayMs) * time.Millisecond, FallbackPollInterval: time.Duration(constants.DefaultFallbackPollSeconds) * time.Second, ParseExistingOnStart: true, ParseExistingLimit: 0}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %+v want %+v", got, want)
	}
	if input.StatsDir != "unresolved" {
		t.Fatal("input mutated")
	}
}

func TestOverwriteSettingsDoesNotApplyEffectsOnPersistenceFailure(t *testing.T) {
	home := t.TempDir()
	t.Setenv("HOME", home)
	svc := settings.NewService()
	old := svc.Get()
	if err := os.WriteFile(filepath.Join(home, constants.ConfigDirName), []byte("blocked"), 0600); err != nil {
		t.Fatal(err)
	}
	s := &Service{settingsSvc: svc}
	next := old
	next.StatsDir = "new-dir"
	if err := s.OverwriteSettings(next); err == nil {
		t.Fatal("expected persistence failure")
	}
	if !reflect.DeepEqual(svc.Get(), old) {
		t.Fatal("failed persistence applied effects")
	}
}

func TestScenarioNotePersistsTargetFormula(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	svc := settings.NewService()
	s := &Service{settingsSvc: svc}
	if err := s.SaveScenarioNote("Alpha", "note", "25", "decay"); err != nil {
		t.Fatal(err)
	}
	got := svc.Get()
	if got.ScenarioNotes["Alpha"].Formula != "decay" {
		t.Fatal(got)
	}
}

func TestConfigurationFormDoesNotOverwriteDedicatedDataSaves(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	svc := settings.NewService()
	s := &Service{settingsSvc: svc}
	stale := svc.Get()
	if err := s.SaveScenarioNote("Alpha", "new note", "25", ""); err != nil {
		t.Fatal(err)
	}
	if err := svc.SetFavoriteBenchmarks([]string{"new favorite"}); err != nil {
		t.Fatal(err)
	}
	stale.Theme = "light"
	if err := s.UpdateSettings(stale); err != nil {
		t.Fatal(err)
	}
	got := svc.Get()
	if got.Theme != "light" || got.ScenarioNotes["Alpha"].Notes != "new note" || !reflect.DeepEqual(got.FavoriteBenchmarks, []string{"new favorite"}) {
		t.Fatalf("form overwrote dedicated data: %+v", got)
	}
	if err := s.ResetSettings(settings.Default(), settings.ResetSelection{Config: true}); err != nil {
		t.Fatal(err)
	}
	if got := svc.Get(); got.Theme != settings.Default().Theme || got.ScenarioNotes["Alpha"].Notes != "new note" {
		t.Fatalf("reset lost unselected data: %+v", got)
	}
}

func TestStopWatcherRemainsAvailableDuringConfigurationTransaction(t *testing.T) {
	s := &Service{watcher: watcher.New(context.Background(), effects.Discard(), models.WatcherConfig{}, nil)}
	s.mu.Lock()
	defer s.mu.Unlock()
	done := make(chan error, 1)
	go func() { done <- s.StopWatcher() }()
	select {
	case err := <-done:
		if err != nil {
			t.Fatal(err)
		}
	case <-time.After(time.Second):
		t.Fatal("Stop blocked behind a configuration/startup transaction")
	}
}
