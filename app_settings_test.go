package main

import (
	"context"
	"errors"
	"os"
	"slices"
	"testing"

	"g00dApp/internal/benchmarks"
	"g00dApp/internal/cache"
	"g00dApp/internal/constants"
	"g00dApp/internal/effects"
	appsettings "g00dApp/internal/settings"
	"g00dApp/internal/tracking"
)

type fakeAutostart struct {
	calls []string
	err   error
}

func (f *fakeAutostart) Enable(args string) error {
	f.calls = append(f.calls, "enable "+args)
	return f.err
}

func (f *fakeAutostart) Disable() error {
	f.calls = append(f.calls, "disable")
	return f.err
}

// newTestApp wires the app as startup does, without a Wails runtime.
func newTestApp(t *testing.T) (*App, *fakeAutostart) {
	t.Helper()
	t.Setenv("HOME", t.TempDir())
	t.Setenv(constants.EnvStatsDirVar, "")
	settingsSvc, cacheSvc := appsettings.NewService(), cache.NewService()
	benchmarkSvc := benchmarks.NewService(settingsSvc, cacheSvc)
	autostartSvc := &fakeAutostart{}
	app := &App{
		ctx:          context.Background(),
		settingsSvc:  settingsSvc,
		cacheSvc:     cacheSvc,
		benchmarkSvc: benchmarkSvc,
		trackingSvc:  tracking.NewService(context.Background(), effects.Discard(), settingsSvc, benchmarkSvc, cacheSvc),
		autostartSvc: autostartSvc,
	}
	t.Cleanup(app.stopProcessWatcher)
	return app, autostartSvc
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

func (a *App) monitoringKovaaks() bool { return a.watcherCancel != nil }

func TestSetAutostartRegistersAndMonitors(t *testing.T) {
	app, autostart := newTestApp(t)
	if err := app.SetAutostart(true); err != nil {
		t.Fatal(err)
	}
	if !app.GetSettings().AutostartEnabled || !app.monitoringKovaaks() || !app.shouldRunInBackground() {
		t.Fatal("autostart not in effect after enabling")
	}
	if err := app.SetAutostart(false); err != nil {
		t.Fatal(err)
	}
	if app.GetSettings().AutostartEnabled || app.monitoringKovaaks() || app.shouldRunInBackground() {
		t.Fatal("autostart still in effect after disabling")
	}
	if want := []string{"enable --monitor", "disable"}; !slices.Equal(autostart.calls, want) {
		t.Fatalf("registration calls = %v, want %v", autostart.calls, want)
	}
}

func TestSetAutostartReportsRegistrationErrors(t *testing.T) {
	for _, enabled := range []bool{true, false} {
		app, autostart := newTestApp(t)
		autostart.err = errors.New("registry denied")
		if err := app.SetAutostart(enabled); !errors.Is(err, autostart.err) {
			t.Errorf("SetAutostart(%v) error = %v", enabled, err)
		}
	}
}

func TestAutostartIsNotTouchedWhenSettingsCannotBeSaved(t *testing.T) {
	app, autostart := newTestApp(t)
	blockSettings(t)
	if err := app.SetAutostart(true); err == nil {
		t.Error("SetAutostart hid the save error")
	}
	if err := app.ResetSettings(true, false, false); err == nil {
		t.Error("ResetSettings hid the save error")
	}
	if len(autostart.calls) != 0 || app.monitoringKovaaks() {
		t.Fatalf("registration calls = %v", autostart.calls)
	}
}

func TestResetConfigTurnsAutostartOff(t *testing.T) {
	app, autostart := newTestApp(t)
	if err := app.SetAutostart(true); err != nil {
		t.Fatal(err)
	}
	if err := app.SaveScenarioNote("Alpha", "keep", "", ""); err != nil {
		t.Fatal(err)
	}
	autostart.calls = nil
	if err := app.ResetSettings(true, false, false); err != nil {
		t.Fatal(err)
	}
	got := app.GetSettings()
	if got.AutostartEnabled || app.monitoringKovaaks() || !slices.Equal(autostart.calls, []string{"disable"}) {
		t.Fatalf("autostart still in effect: enabled=%v calls=%v", got.AutostartEnabled, autostart.calls)
	}
	if got.ScenarioNotes["Alpha"].Notes != "keep" {
		t.Fatal("reset of the configuration dropped notes")
	}

	autostart.err = errors.New("registry denied")
	if err := app.ResetSettings(true, false, false); !errors.Is(err, autostart.err) {
		t.Fatalf("reset error = %v, want the registration error", err)
	}
}

func TestResetWithoutConfigLeavesAutostartAlone(t *testing.T) {
	app, autostart := newTestApp(t)
	if err := app.SetAutostart(true); err != nil {
		t.Fatal(err)
	}
	if err := app.SaveScenarioNote("Alpha", "drop", "", ""); err != nil {
		t.Fatal(err)
	}
	if err := app.SetFavoriteBenchmarks([]string{"one"}); err != nil {
		t.Fatal(err)
	}
	autostart.calls = nil
	if err := app.ResetSettings(false, true, true); err != nil {
		t.Fatal(err)
	}
	got := app.GetSettings()
	if !got.AutostartEnabled || !app.monitoringKovaaks() || len(autostart.calls) != 0 {
		t.Fatalf("autostart changed: enabled=%v calls=%v", got.AutostartEnabled, autostart.calls)
	}
	if len(got.ScenarioNotes) != 0 || len(got.FavoriteBenchmarks) != 0 {
		t.Fatal("selected data not reset")
	}
}

func TestQuittingOverridesRunningInTheBackground(t *testing.T) {
	app, _ := newTestApp(t)
	if err := app.SetAutostart(true); err != nil {
		t.Fatal(err)
	}
	app.isQuitting.Store(true)
	if app.shouldRunInBackground() {
		t.Fatal("the app would hide instead of quitting")
	}
}

func TestUpdateSettingsRequiresSteamID(t *testing.T) {
	app, _ := newTestApp(t)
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
