package main

import (
	"context"
	"os"
	"testing"

	"g00dApp/internal/benchmarks"
	"g00dApp/internal/cache"
	"g00dApp/internal/constants"
	"g00dApp/internal/effects"
	appsettings "g00dApp/internal/settings"
	"g00dApp/internal/tracking"
)

// newTestApp wires the app as startup does, without a Wails runtime.
func newTestApp(t *testing.T) *App {
	t.Helper()
	t.Setenv("HOME", t.TempDir())
	t.Setenv(constants.EnvStatsDirVar, "")
	settingsSvc, cacheSvc := appsettings.NewService(), cache.NewService()
	benchmarkSvc := benchmarks.NewService(settingsSvc, cacheSvc)
	return &App{
		ctx:          context.Background(),
		settingsSvc:  settingsSvc,
		cacheSvc:     cacheSvc,
		benchmarkSvc: benchmarkSvc,
		trackingSvc:  tracking.NewService(context.Background(), effects.Discard(), settingsSvc, benchmarkSvc, cacheSvc),
	}
}

// blockSettings makes every later settings save fail.
func blockSettings(t *testing.T) {
	t.Helper()
	dir, err := appsettings.GetConfigDir()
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

func TestResetSettingsReportsSaveError(t *testing.T) {
	app := newTestApp(t)
	blockSettings(t)
	if err := app.ResetSettings(true, false, false); err == nil {
		t.Error("ResetSettings hid the save error")
	}
}

func TestResetConfigPreservesNotes(t *testing.T) {
	app := newTestApp(t)
	if err := app.SaveScenarioNote("Alpha", "keep", "", ""); err != nil {
		t.Fatal(err)
	}
	if err := app.ResetSettings(true, false, false); err != nil {
		t.Fatal(err)
	}
	got := app.GetSettings()
	if got.ScenarioNotes["Alpha"].Notes != "keep" {
		t.Fatal("reset of the configuration dropped notes")
	}
}

func TestResetNotesAndFavoritesWithoutConfig(t *testing.T) {
	app := newTestApp(t)
	if err := app.SaveScenarioNote("Alpha", "drop", "", ""); err != nil {
		t.Fatal(err)
	}
	if err := app.SetFavoriteBenchmarks([]string{"one"}); err != nil {
		t.Fatal(err)
	}
	if err := app.ResetSettings(false, true, true); err != nil {
		t.Fatal(err)
	}
	got := app.GetSettings()
	if len(got.ScenarioNotes) != 0 || len(got.FavoriteBenchmarks) != 0 {
		t.Fatal("selected data not reset")
	}
}

func TestUpdateSettingsRequiresSteamID(t *testing.T) {
	app := newTestApp(t)
	s := app.GetSettings()
	const id = "76561198000000000"
	s.SteamIDOverride = " " + id + " "
	if err := app.UpdateSettings(s); err != nil {
		t.Fatal(err)
	}
	for _, invalid := range []string{"", "   ", "1234", "7656119800000000x", id + "0"} {
		s.SteamIDOverride = invalid
		if err := app.UpdateSettings(s); err == nil {
			t.Errorf("accepted invalid Steam ID %q", invalid)
		}
		if got := app.GetSettings().SteamIDOverride; got != id {
			t.Fatalf("saved ID = %q, want %q", got, id)
		}
	}
}

func TestLegacyLoginCommandOnlyMatchesThisInstallation(t *testing.T) {
	const exe = `C:\Program Files\g00dApp\g00dApp.exe`
	for command, want := range map[string]bool{
		`"C:\Program Files\g00dApp\g00dApp.exe" --monitor`:          true,
		`"c:\program files\g00dApp\g00dApp.exe" --monitor`:          true,
		`"D:\Games\g00dApp.exe" --monitor`:                          false,
		`"C:\Program Files\g00dApp\g00dApp.exe"`:                    false,
		`"C:\Program Files\g00dApp\g00dApp.exe" --monitor --custom`: false,
	} {
		if got := isLegacyLoginCommand(command, exe); got != want {
			t.Errorf("login command %q matched = %t, want %t", command, got, want)
		}
	}
}
