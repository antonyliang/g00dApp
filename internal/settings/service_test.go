package settings

import (
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"sync"
	"testing"

	"g00dApp/internal/constants"
	"g00dApp/internal/models"
)

func populatedSettings() models.Settings {
	return models.Settings{SteamIDOverride: "123", SessionGapMinutes: 31, FavoriteBenchmarks: []string{"one"}, ScenarioNotes: map[string]models.ScenarioNote{"a": {Notes: "before"}}}
}

// replaceSettings commits next whole, notes and favorites included.
func replaceSettings(s *Service, next models.Settings) error {
	return s.modify(func(models.Settings) models.Settings { return cloneSettings(next) })
}

func TestCloneSettingsIsolation(t *testing.T) {
	original := populatedSettings()
	copy := cloneSettings(original)
	copy.FavoriteBenchmarks[0] = "changed"
	copy.ScenarioNotes["a"] = models.ScenarioNote{}
	if !reflect.DeepEqual(original, populatedSettings()) {
		t.Fatal("clone shares input collections")
	}
	if got := cloneSettings(models.Settings{}); got.FavoriteBenchmarks != nil || got.ScenarioNotes != nil {
		t.Fatal("nil collections changed")
	}
}

func TestSettingsSnapshotsAndInputsAreIsolated(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	s := NewService()
	input := populatedSettings()
	if err := replaceSettings(s, input); err != nil {
		t.Fatal(err)
	}
	input.FavoriteBenchmarks[0] = "outside"
	input.ScenarioNotes["a"] = models.ScenarioNote{}
	snapshot := s.Get()
	snapshot.FavoriteBenchmarks[0] = "outside"
	snapshot.ScenarioNotes["a"] = models.ScenarioNote{}
	if got := s.Get(); got.FavoriteBenchmarks[0] != "one" || got.ScenarioNotes["a"].Notes != "before" {
		t.Fatalf("aliased state: %+v", got)
	}
	ids := []string{"favorite"}
	if err := s.SetFavoriteBenchmarks(ids); err != nil {
		t.Fatal(err)
	}
	ids[0] = "outside"
	returned := s.GetFavoriteBenchmarks()
	returned[0] = "outside"
	if s.GetFavoriteBenchmarks()[0] != "favorite" {
		t.Fatal("favorite ownership leaked")
	}
}

func TestFailedSettingsSavePreservesMemoryAndFile(t *testing.T) {
	home := t.TempDir()
	t.Setenv("HOME", home)
	s := NewService()
	if err := replaceSettings(s, populatedSettings()); err != nil {
		t.Fatal(err)
	}
	path, _ := Path()
	before, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	// Blocking creation of a temporary sibling fails before replacement.
	backup := filepath.Join(home, "saved")
	if err := os.Rename(filepath.Dir(path), backup); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Dir(path), []byte("blocked"), 0600); err != nil {
		t.Fatal(err)
	}
	next := s.Get()
	next.SessionGapMinutes = 45
	if err := replaceSettings(s, next); err == nil {
		t.Fatal("expected blocked destination")
	}
	if s.Get().SessionGapMinutes != 31 {
		t.Fatal("failed save changed memory")
	}
	saved, err := os.ReadFile(filepath.Join(backup, filepath.Base(path)))
	if err != nil {
		t.Fatal(err)
	}
	if string(saved) != string(before) {
		t.Fatal("failed save changed original file")
	}
}

func TestLoadPreservesMalformedFileAndDefaultsOmittedFields(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	path, _ := Path()
	os.MkdirAll(filepath.Dir(path), 0700)
	malformed := []byte(`{"theme":`)
	os.WriteFile(path, malformed, 0600)
	s := NewService()
	if err := s.Load(); err == nil {
		t.Fatal("expected malformed JSON error")
	}
	got, _ := os.ReadFile(path)
	if string(got) != string(malformed) {
		t.Fatal("load overwrote file")
	}
	os.WriteFile(path, []byte(`{"sessionGapMinutes":31}`), 0600)
	if err := s.Load(); err != nil {
		t.Fatal(err)
	}
	if s.Get().MaxExistingOnStart != Default().MaxExistingOnStart {
		t.Fatal("omitted startup cap lost default")
	}
	os.WriteFile(path, []byte(`{"maxExistingOnStart":0}`), 0600)
	if err := s.Load(); err != nil {
		t.Fatal(err)
	}
	if s.Get().MaxExistingOnStart != 0 {
		t.Fatal("explicit unlimited startup cap lost")
	}
}

func TestConcurrentNotesRetainIndependentUpdates(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	s := NewService()
	var wg sync.WaitGroup
	for _, name := range []string{"a", "b", "c", "d"} {
		wg.Add(1)
		go func(name string) {
			defer wg.Done()
			if err := s.SaveScenarioNote(name, models.ScenarioNote{Notes: name}); err != nil {
				t.Error(err)
			}
		}(name)
	}
	wg.Wait()
	got := s.Get()
	if len(got.ScenarioNotes) != 4 {
		t.Fatalf("lost notes: %+v", got)
	}
	reloaded := NewService()
	if err := reloaded.Load(); err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(got, reloaded.Get()) {
		t.Fatal("persisted notes differ")
	}
}

func TestResetSelections(t *testing.T) {
	current := populatedSettings()
	defaults := models.Settings{SessionGapMinutes: 20}
	for mask := 0; mask < 8; mask++ {
		selected := ResetSelection{Config: mask&1 != 0, Favorites: mask&2 != 0, ScenarioNotes: mask&4 != 0}
		got := Reset(current, defaults, selected)
		want := populatedSettings()
		if selected.Config {
			want.SessionGapMinutes = 20
			want.SteamIDOverride = ""
		}
		if selected.Favorites {
			want.FavoriteBenchmarks = nil
		}
		if selected.ScenarioNotes {
			want.ScenarioNotes = nil
		}
		if !reflect.DeepEqual(got, want) {
			t.Fatalf("selection %+v: got %+v want %+v", selected, got, want)
		}
		if len(got.FavoriteBenchmarks) > 0 {
			got.FavoriteBenchmarks[0] = "changed"
		}
		if got.ScenarioNotes != nil {
			delete(got.ScenarioNotes, "a")
		}
		if !reflect.DeepEqual(current, populatedSettings()) {
			t.Fatal("reset mutated original")
		}
	}
}

func TestSanitizeDefaultsAndExplicitUnlimitedCap(t *testing.T) {
	got := Sanitize(models.Settings{MaxExistingOnStart: 0})
	if got.SessionGapMinutes <= 0 || got.ScenarioNotes == nil {
		t.Fatal("missing defaults")
	}
	if got.MaxExistingOnStart != 0 {
		t.Fatal("zero means unlimited")
	}
	if Sanitize(models.Settings{MaxExistingOnStart: -1}).MaxExistingOnStart != Default().MaxExistingOnStart {
		t.Fatal("negative cap not restored")
	}
	input := populatedSettings()
	if Sanitize(input).SessionGapMinutes != 31 {
		t.Fatal("valid setting replaced")
	}
}

func TestLoadDotEnvReportsScannerErrors(t *testing.T) {
	path := filepath.Join(t.TempDir(), ".env")
	os.WriteFile(path, []byte(strings.Repeat("x", 70*1024)), 0600)
	if err := loadDotEnv(path); err == nil {
		t.Fatal("expected scanner token-too-long error")
	}
}

func TestLoadDotEnvSyntaxAndEnvironmentPrecedence(t *testing.T) {
	t.Setenv("G00DAPP_TEST_KEEP", "real")
	t.Setenv("G00DAPP_TEST_NEW", "")
	path := filepath.Join(t.TempDir(), ".env")
	os.WriteFile(path, []byte("# comment\n// comment\n; comment\nexport G00DAPP_TEST_NEW='two words'\nG00DAPP_TEST_KEEP=other\nmalformed\n"), 0600)
	if err := loadDotEnv(path); err != nil {
		t.Fatal(err)
	}
	if os.Getenv("G00DAPP_TEST_NEW") != "two words" || os.Getenv("G00DAPP_TEST_KEEP") != "real" {
		t.Fatal("wrong environment parsing")
	}
}

func TestWithConfigPreservesIndependentDataAndOwnsItsResult(t *testing.T) {
	current := populatedSettings()
	configuration := models.Settings{SessionGapMinutes: 45, FavoriteBenchmarks: []string{"stale"}, ScenarioNotes: map[string]models.ScenarioNote{"stale": {}}}
	got := WithConfig(current, configuration)
	if got.SessionGapMinutes != 45 || !reflect.DeepEqual(got.FavoriteBenchmarks, current.FavoriteBenchmarks) || !reflect.DeepEqual(got.ScenarioNotes, current.ScenarioNotes) {
		t.Fatalf("configuration replaced independent data: %+v", got)
	}
	got.FavoriteBenchmarks[0] = "outside"
	got.ScenarioNotes["a"] = models.ScenarioNote{}
	if !reflect.DeepEqual(current, populatedSettings()) || configuration.FavoriteBenchmarks[0] != "stale" {
		t.Fatal("configuration projection shares mutable input")
	}
}

func TestStaleConfigurationSavePreservesNewNotesAndFavorites(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	s := NewService()
	stale := s.Get()
	if err := s.SaveScenarioNote("Alpha", models.ScenarioNote{Notes: "new note"}); err != nil {
		t.Fatal(err)
	}
	if err := s.SetFavoriteBenchmarks([]string{"new favorite"}); err != nil {
		t.Fatal(err)
	}
	stale.SessionGapMinutes = 31
	if err := s.UpdateConfig(stale); err != nil {
		t.Fatal(err)
	}
	got := s.Get()
	if got.SessionGapMinutes != 31 || got.ScenarioNotes["Alpha"].Notes != "new note" || !reflect.DeepEqual(got.FavoriteBenchmarks, []string{"new favorite"}) {
		t.Fatalf("stale configuration lost unrelated changes: %+v", got)
	}
	reloaded := NewService()
	if err := reloaded.Load(); err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(got, reloaded.Get()) {
		t.Fatal("saved collections differ")
	}
}

func TestTransactionalResetPreservesLatestUnselectedCollections(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	s := NewService()
	if err := replaceSettings(s, populatedSettings()); err != nil {
		t.Fatal(err)
	}
	if err := s.SaveScenarioNote("latest", models.ScenarioNote{Notes: "preserve"}); err != nil {
		t.Fatal(err)
	}
	if err := s.ResetSelected(Default(), ResetSelection{Config: true}); err != nil {
		t.Fatal(err)
	}
	got := s.Get()
	if got.SessionGapMinutes != Default().SessionGapMinutes || got.SteamIDOverride != "" || got.ScenarioNotes["latest"].Notes != "preserve" || !reflect.DeepEqual(got.FavoriteBenchmarks, []string{"one"}) {
		t.Fatalf("reset did not respect selected ownership: %+v", got)
	}
}

func TestScalarTransactionsRetainConcurrentIndependentEdits(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	s := NewService()
	var writers sync.WaitGroup
	writers.Add(3)
	go func() {
		defer writers.Done()
		if err := s.SaveScenarioNote("latest", models.ScenarioNote{Notes: "retain"}); err != nil {
			t.Error(err)
		}
	}()
	go func() {
		defer writers.Done()
		if err := s.UpdateConfig(models.Settings{SessionGapMinutes: 34}); err != nil {
			t.Error(err)
		}
	}()
	go func() {
		defer writers.Done()
		if err := s.SetFavoriteBenchmarks([]string{"selected"}); err != nil {
			t.Error(err)
		}
	}()
	writers.Wait()
	got := s.Get()
	if !reflect.DeepEqual(got.FavoriteBenchmarks, []string{"selected"}) || got.SessionGapMinutes != 34 || got.ScenarioNotes["latest"].Notes != "retain" {
		t.Fatalf("scalar transaction lost another edit: %+v", got)
	}
}

func TestStatsDirectorySeparators(t *testing.T) {
	const defaultPath = `C:\Program Files (x86)\Steam\steamapps\common\FPSAimTrainer\FPSAimTrainer\stats`
	if constants.DefaultWindowsKovaaksStatsDir != defaultPath {
		t.Fatalf("invalid Windows default: %q", constants.DefaultWindowsKovaaksStatsDir)
	}
	for input, want := range map[string]string{
		strings.ReplaceAll(defaultPath, `\`, `\\`): defaultPath,
		`D:\\Steam Library\\stats`:                 `D:\Steam Library\stats`,
		`\\server\share\stats`:                     `\\server\share\stats`,
		`\\?\C:\stats`:                             `\\?\C:\stats`,
		`/home/user/a\\b/stats`:                    `/home/user/a\\b/stats`,
	} {
		if got := Sanitize(models.Settings{StatsDir: input}).StatsDir; got != want {
			t.Errorf("stats directory %q became %q, want %q", input, got, want)
		}
	}
}
