package updater

import (
	"errors"
	"os"
	"path/filepath"
	"testing"
)

func TestSwapAndLaunch(t *testing.T) {
	for _, tc := range []struct {
		name                                      string
		noDownload, refuseLaunch, unrelatedBackup bool
	}{
		{name: "keeps the filename and previous executable"},
		{name: "restores original if the staged file is unavailable", noDownload: true},
		{name: "restores original when launch fails", refuseLaunch: true},
		{name: "does not replace an unrelated backup", unrelatedBackup: true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			dir := t.TempDir()
			current := filepath.Join(dir, "My app (portable).exe")
			next := filepath.Join(dir, "download.exe")
			backup := current + ".previous"
			write := func(path, contents string) {
				t.Helper()
				if err := os.WriteFile(path, []byte(contents), 0600); err != nil {
					t.Fatal(err)
				}
			}
			check := func(path, expected string) {
				t.Helper()
				content, err := os.ReadFile(path)
				if err != nil || string(content) != expected {
					t.Fatalf("read %s: got %q, %v, want %q", path, content, err, expected)
				}
			}
			write(current, "original")
			if !tc.noDownload {
				write(next, "updated")
			}
			if tc.unrelatedBackup {
				write(backup, "unrelated")
			}
			launched := false
			err := swapAndLaunch(current, next, func(path string) error {
				if path != current {
					t.Fatalf("wrong executable: %s", path)
				}
				check(path, "updated")
				check(backup, "original")
				launched = true
				if tc.refuseLaunch {
					return errors.New("cannot launch")
				}
				return nil
			})
			if launched != (!tc.noDownload && !tc.unrelatedBackup) {
				t.Fatalf("launched = %t", launched)
			}
			if tc.noDownload || tc.refuseLaunch || tc.unrelatedBackup {
				if err == nil {
					t.Fatal("expected failure")
				}
				check(current, "original")
				if tc.unrelatedBackup {
					check(backup, "unrelated")
				}
			} else {
				if err != nil {
					t.Fatal(err)
				}
				check(current, "updated")
				check(backup, "original")
			}
		})
	}
}
