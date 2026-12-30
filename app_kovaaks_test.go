package main

import (
	"encoding/json"
	"g00dApp/internal/constants"
	"g00dApp/internal/settings"
	"os"
	"path/filepath"
	"reflect"
	"testing"
)

func TestScenarioURILaunchesChallengeAndEscapesQueryDelimiters(t *testing.T) {
	got, err := scenarioURI(" ✦ Aim+;name=abc&?#/% ")
	if err != nil || got != "steam://run/824270//?action=jump-to-scenario&name=%E2%9C%A6%20Aim%2B%3Bname%3Dabc%26%3F%23%2F%25&mode=challenge" {
		t.Fatalf("unsafe or invalid Steam URI: %q %v", got, err)
	}
	for _, name := range []string{" ", "x\x00y", "abc\ndef"} {
		if _, err := scenarioURI(name); err == nil {
			t.Fatalf("accepted %q", name)
		}
	}
}

func TestBuildPlaylistRejectsUnsafeMenuNamesAndInvalidScenarios(t *testing.T) {
	for _, name := range []string{" ", "..", "../Outside", `..\outside`, "C:drive", "ADS:stream", "NUL\x00", "Hi?", "Hi."} {
		if _, err := buildPlaylist(name, []string{"Test"}); err == nil {
			t.Fatalf("accepted %q", name)
		}
	}
	for _, scenarios := range [][]string{nil, {" "}, {"A", "B\x00C"}} {
		if _, err := buildPlaylist("Menu", scenarios); err == nil {
			t.Fatalf("accepted %q", scenarios)
		}
	}
}

func TestExportPlaylistWritesUniqueScenariosInOrderAndReplacesEdits(t *testing.T) {
	root := t.TempDir()
	stats := filepath.Join(root, "stats")
	games := filepath.Join(root, "Saved", "SaveGames")
	if err := os.Mkdir(stats, 0755); err != nil {
		t.Fatal(err)
	}
	t.Setenv(constants.EnvStatsDirVar, stats)
	app := &App{settingsSvc: settings.NewService()}
	if _, err := app.ExportPlaylist("Daily", []string{"Test"}); err == nil {
		t.Fatal("accepted missing SaveGames")
	}
	if err := os.MkdirAll(games, 0755); err != nil {
		t.Fatal(err)
	}
	path, err := app.ExportPlaylist("Daily", []string{" VT Pasu ", "✦ Aim", "vt pasu"})
	if err != nil || path != filepath.Join(games, "Playlists", "g00dApp - Daily.json") {
		t.Fatalf("%q %v", path, err)
	}
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	var file struct {
		PlaylistName string
		ScenarioList []struct {
			ScenarioName string
			PlayCount    int
		}
	}
	if err := json.Unmarshal(data, &file); err != nil {
		t.Fatal(err)
	}
	if file.PlaylistName != "g00dApp - Daily" || !reflect.DeepEqual(file.ScenarioList, []struct {
		ScenarioName string
		PlayCount    int
	}{{"VT Pasu", 1}, {"✦ Aim", 1}}) {
		t.Fatal(file)
	}
	// Kovaak's can rewrite the file without g00dApp's original metadata.
	edited := `{"playlistName":"g00dApp - Daily","scenarioList":[{"scenarioName":"Edited","playCount":3}]}`
	if err := os.WriteFile(path, []byte(edited), 0644); err != nil {
		t.Fatal(err)
	}
	if got, err := app.ExportPlaylist("Daily", []string{"Updated"}); err != nil || got != path {
		t.Fatalf("re-export returned %q, %v", got, err)
	}
	data, err = os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	var updated localPlaylist
	if err := json.Unmarshal(data, &updated); err != nil {
		t.Fatal(err)
	}
	if updated.Name != file.PlaylistName || !reflect.DeepEqual(updated.Scenarios, []playlistScenario{{Name: "Updated", Plays: 1}}) {
		t.Fatalf("re-export did not replace the playlist: %s", data)
	}

	if err := os.Mkdir(filepath.Join(games, "Playlists", "g00dApp - Blocked.json"), 0755); err != nil {
		t.Fatal(err)
	}
	if _, err := app.ExportPlaylist("Blocked", []string{"Test"}); err == nil {
		t.Fatal("accepted a directory as a playlist")
	}
}
