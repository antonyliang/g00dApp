package tracking

import (
	"context"
	"os"
	"path/filepath"
	"reflect"
	"testing"

	"g00dApp/internal/benchmarks"
	"g00dApp/internal/cache"
	"g00dApp/internal/constants"
	"g00dApp/internal/effects"
	"g00dApp/internal/models"
	"g00dApp/internal/settings"
)

func TestUpdateSettingsDoesNotApplyEffectsOnPersistenceFailure(t *testing.T) {
	home := t.TempDir()
	t.Setenv("HOME", home)
	svc := settings.NewService()
	old := svc.Get()
	if err := os.WriteFile(filepath.Join(home, constants.ConfigDirName), []byte("blocked"), 0600); err != nil {
		t.Fatal(err)
	}
	s := NewService(context.Background(), effects.Discard(), svc, benchmarks.NewService(svc, cache.NewService()), cache.NewService())
	next := old
	next.StatsDir = "new-dir"
	if err := s.UpdateSettings(next); err == nil {
		t.Fatal("expected persistence failure")
	}
	if !reflect.DeepEqual(svc.Get(), old) {
		t.Fatal("failed persistence applied effects")
	}
}

func TestConfigurationFormDoesNotOverwriteDedicatedDataSaves(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	svc := settings.NewService()
	s := NewService(context.Background(), effects.Discard(), svc, benchmarks.NewService(svc, cache.NewService()), cache.NewService())
	stale := svc.Get()
	if err := svc.SaveScenarioNote("Alpha", models.ScenarioNote{Notes: "new note"}); err != nil {
		t.Fatal(err)
	}
	if err := svc.SetFavoriteBenchmarks([]string{"new favorite"}); err != nil {
		t.Fatal(err)
	}
	stale.SessionGapMinutes = 31
	if err := s.UpdateSettings(stale); err != nil {
		t.Fatal(err)
	}
	got := svc.Get()
	if got.SessionGapMinutes != 31 || got.ScenarioNotes["Alpha"].Notes != "new note" || !reflect.DeepEqual(got.FavoriteBenchmarks, []string{"new favorite"}) {
		t.Fatalf("form overwrote dedicated data: %+v", got)
	}
	if err := s.ResetSettings(settings.Default(), settings.ResetSelection{Config: true}); err != nil {
		t.Fatal(err)
	}
	if got := svc.Get(); got.SessionGapMinutes != settings.Default().SessionGapMinutes || got.ScenarioNotes["Alpha"].Notes != "new note" {
		t.Fatalf("reset lost unselected data: %+v", got)
	}
}
