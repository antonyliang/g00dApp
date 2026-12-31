package settings

import (
	"errors"
	"os"
	"path/filepath"
	"testing"
	"time"

	"g00dApp/internal/models"
)

// writeSettingsFile puts data where Load looks for it, under a throwaway home.
func writeSettingsFile(t *testing.T, data string) string {
	t.Helper()
	t.Setenv("HOME", t.TempDir())
	path, err := Path()
	if err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(data), 0o600); err != nil {
		t.Fatal(err)
	}
	return path
}

func readFile(t *testing.T, path string) string {
	t.Helper()
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	return string(data)
}

func backups(t *testing.T, path string) []string {
	t.Helper()
	found, err := filepath.Glob(path + ".unreadable-*")
	if err != nil {
		t.Fatal(err)
	}
	return found
}

func saveNote(s *Service, name string) error {
	return s.SaveScenarioNote(name, models.ScenarioNote{Notes: name})
}

func TestUnparseableSettingsAreBackedUpOnceBeforeTheFirstSave(t *testing.T) {
	const broken = `{"scenarioNotes":{"Alpha":{"notes":"precious"}},`
	path := writeSettingsFile(t, broken)
	s := NewService()
	if err := s.Load(); err == nil {
		t.Fatal("expected a parse error")
	}
	if readFile(t, path) != broken || len(backups(t, path)) != 0 {
		t.Fatal("a failed load touched the file")
	}

	for _, name := range []string{"one", "two", "three"} {
		if err := saveNote(s, name); err != nil {
			t.Fatal(err)
		}
	}
	found := backups(t, path)
	if len(found) != 1 || readFile(t, found[0]) != broken {
		t.Fatalf("backups = %v, want one holding the original", found)
	}
	reloaded := NewService()
	if err := reloaded.Load(); err != nil {
		t.Fatal(err)
	}
	if len(reloaded.Get().ScenarioNotes) != 3 {
		t.Fatalf("saved notes = %v", reloaded.Get().ScenarioNotes)
	}
}

func TestInaccessibleSettingsAreBackedUp(t *testing.T) {
	const original = `{"sessionGapMinutes":31}`
	path := writeSettingsFile(t, original)
	if err := os.Chmod(path, 0); err != nil {
		t.Fatal(err)
	}
	if _, err := os.ReadFile(path); err == nil {
		t.Skip("file permissions do not restrict this user")
	}
	s := NewService()
	if err := s.Load(); err == nil {
		t.Fatal("expected a read error")
	}
	if err := saveNote(s, "one"); err != nil {
		t.Fatal(err)
	}
	found := backups(t, path)
	if len(found) != 1 {
		t.Fatalf("backups = %v, want one", found)
	}
	if err := os.Chmod(found[0], 0o600); err != nil {
		t.Fatal(err)
	}
	if readFile(t, found[0]) != original {
		t.Fatal("backup differs from the original")
	}
}

func TestFailedBackupRefusesToSave(t *testing.T) {
	path := writeSettingsFile(t, "broken")
	s := NewService()
	if err := s.Load(); err == nil {
		t.Fatal("expected a parse error")
	}
	denied := errors.New("denied")
	s.setAside = func(string) error { return denied }
	for range 2 {
		if err := saveNote(s, "one"); !errors.Is(err, denied) {
			t.Fatalf("save error = %v, want the backup failure", err)
		}
	}
	if readFile(t, path) != "broken" || len(s.Get().ScenarioNotes) != 0 {
		t.Fatal("a refused save changed the file or memory")
	}

	s.setAside = setAsideUnreadable
	if err := saveNote(s, "one"); err != nil {
		t.Fatal(err)
	}
	if len(backups(t, path)) != 1 {
		t.Fatal("backup not retried after it failed")
	}
}

func TestSaveSucceedsWhenTheUnreadableFileIsGone(t *testing.T) {
	path := writeSettingsFile(t, "broken")
	s := NewService()
	if err := s.Load(); err == nil {
		t.Fatal("expected a parse error")
	}
	if err := os.Remove(path); err != nil {
		t.Fatal(err)
	}
	if err := saveNote(s, "one"); err != nil {
		t.Fatal(err)
	}
	if len(backups(t, path)) != 0 {
		t.Fatal("backed up a missing file")
	}
}

func TestReadableSettingsAreNotBackedUp(t *testing.T) {
	path := writeSettingsFile(t, "broken")
	s := NewService()
	if err := s.Load(); err == nil {
		t.Fatal("expected a parse error")
	}
	if err := os.WriteFile(path, []byte(`{"sessionGapMinutes":31}`), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := s.Load(); err != nil {
		t.Fatal(err)
	}
	if err := saveNote(s, "one"); err != nil {
		t.Fatal(err)
	}
	if len(backups(t, path)) != 0 || s.Get().SessionGapMinutes != 31 {
		t.Fatal("a repaired file was treated as unreadable")
	}
}

func TestBackupNamesNeverReuseAnExistingFile(t *testing.T) {
	path := filepath.Join(t.TempDir(), "settings.json")
	at := time.Date(2026, 1, 2, 3, 4, 5, 0, time.UTC)
	seen := map[string]bool{}
	for range 3 {
		backup, err := unusedBackupPath(path, at)
		if err != nil {
			t.Fatal(err)
		}
		if seen[backup] {
			t.Fatalf("%s offered twice", backup)
		}
		seen[backup] = true
		if err := os.WriteFile(backup, nil, 0o600); err != nil {
			t.Fatal(err)
		}
	}
	if !seen[path+".unreadable-20260102-030405"] {
		t.Fatalf("names lack the timestamp: %v", seen)
	}
}

func TestLoadIgnoresRemovedFields(t *testing.T) {
	writeSettingsFile(t, `{"personaNameOverride":"player","theme":"light","font":"inter","autostartEnabled":true,"steamInstallDir":"C:\\\\Steam","sessionGapMinutes":31,"favoriteBenchmarks":["one"]}`)
	s := NewService()
	if err := s.Load(); err != nil {
		t.Fatal(err)
	}
	if got := s.Get(); got.SessionGapMinutes != 31 || len(got.FavoriteBenchmarks) != 1 {
		t.Fatalf("settings lost: %+v", got)
	}
}
