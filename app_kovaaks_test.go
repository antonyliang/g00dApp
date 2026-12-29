package main

import (
	"bytes"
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

func TestExportPlaylistWritesUniqueScenariosInOrderAndProtectsEdits(t *testing.T) {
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
	if _, err := app.ExportPlaylist("Daily", []string{"Updated"}); err != nil {
		t.Fatal(err)
	}
	data, err = os.ReadFile(path)
	if err != nil || !bytes.Contains(data, []byte("Updated")) {
		t.Fatalf("re-export failed: %s %v", data, err)
	}
	for _, protected := range [][]byte{bytes.ReplaceAll(data, []byte("Updated"), []byte("Edited")), []byte(`{"playlistName":"g00dApp - Daily","scenarioList":[]}`)} {
		if err := os.WriteFile(path, protected, 0644); err != nil {
			t.Fatal(err)
		}
		if _, err := app.ExportPlaylist("Daily", []string{"Test"}); err == nil {
			t.Fatal("accepted user playlist")
		}
		if got, err := os.ReadFile(path); err != nil || !bytes.Equal(got, protected) {
			t.Fatal("changed user playlist")
		}
	}
}
