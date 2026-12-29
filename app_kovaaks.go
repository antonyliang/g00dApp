package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"unicode"
	"unicode/utf8"

	"g00dApp/internal/atomicfile"
	"g00dApp/internal/constants"
)

// LaunchScenario hands a single scenario to Steam. A successful handoff
// does not tell us whether the player has started the challenge.
func (a *App) LaunchScenario(name string) error {
	uri, err := scenarioURI(name)
	if err != nil {
		return err
	}
	return openSteam(uri)
}

func scenarioURI(name string) (string, error) {
	name = strings.TrimSpace(name)
	if name == "" || !utf8.ValidString(name) || strings.IndexFunc(name, unicode.IsControl) >= 0 {
		return "", errors.New("invalid scenario name")
	}
	// Match the game's Challenge link. Escape just the scenario name so
	// spaces, literal plus signs and query separators survive Steam.
	escaped := strings.ReplaceAll(url.QueryEscape(name), "+", "%20")
	return "steam://run/824270//?action=jump-to-scenario&name=" + escaped + "&mode=challenge", nil
}

type playlistScenario struct {
	Name  string `json:"scenarioName"`
	Plays int    `json:"playCount"`
}

type localPlaylist struct {
	Name        string             `json:"playlistName"`
	Scenarios   []playlistScenario `json:"scenarioList"`
	Favorite    bool               `json:"isFavorite"`
	GeneratedBy string             `json:"generatedBy"`
}

func buildPlaylist(menuName string, scenarios []string) (localPlaylist, error) {
	menuName = strings.TrimSpace(menuName)
	if menuName == "" || !utf8.ValidString(menuName) || strings.HasSuffix(menuName, ".") ||
		strings.ContainsAny(menuName, `<>:"/\|?*`) || strings.IndexFunc(menuName, unicode.IsControl) >= 0 {
		return localPlaylist{}, errors.New("choose a menu name valid for Windows filenames")
	}
	playlist := localPlaylist{Name: constants.AppName + " - " + menuName}
	seen := make(map[string]bool)
	for _, name := range scenarios {
		name = strings.TrimSpace(name)
		if name == "" || !utf8.ValidString(name) || strings.IndexFunc(name, unicode.IsControl) >= 0 {
			return localPlaylist{}, errors.New("invalid scenario name")
		}
		key := strings.ToLower(name)
		if !seen[key] {
			seen[key] = true
			playlist.Scenarios = append(playlist.Scenarios, playlistScenario{Name: name, Plays: 1})
		}
	}
	if len(playlist.Scenarios) == 0 {
		return localPlaylist{}, errors.New("add scenarios before exporting")
	}
	return playlist, nil
}

// Include a fingerprint to avoid replacing playlists changed outside g00dApp.
func encodePlaylist(playlist localPlaylist) ([]byte, error) {
	playlist.GeneratedBy = ""
	contents, err := json.Marshal(playlist)
	if err != nil {
		return nil, err
	}
	playlist.GeneratedBy = fmt.Sprintf("%s:%x", constants.AppName, sha256.Sum256(contents))
	return json.MarshalIndent(playlist, "", "  ")
}

// ExportPlaylist creates a local playlist of online scenarios. Kovaak's
// receives one play per scenario, irrespective of training goals.
func (a *App) ExportPlaylist(menuName string, scenarios []string) (string, error) {
	playlist, err := buildPlaylist(menuName, scenarios)
	if err != nil {
		return "", err
	}
	stats := filepath.Clean(a.settingsSvc.Get().StatsDir)
	if !filepath.IsAbs(stats) || !strings.EqualFold(filepath.Base(stats), "stats") {
		return "", errors.New("select the Kovaak's stats folder in Settings before exporting")
	}
	root := filepath.Dir(stats)
	saved := filepath.Join(root, "Saved")
	games := filepath.Join(saved, "SaveGames")
	dir := filepath.Join(games, "Playlists")
	for _, folder := range []string{stats, saved, games, dir} {
		info, err := os.Lstat(folder)
		if folder == dir && errors.Is(err, fs.ErrNotExist) {
			break // The game might not have any local playlists yet.
		}
		if err != nil || !info.IsDir() || info.Mode()&os.ModeSymlink != 0 {
			return "", fmt.Errorf("expected a Kovaak's folder at %s", folder)
		}
	}

	path := filepath.Join(dir, playlist.Name+".json")
	if info, err := os.Lstat(path); err == nil {
		if !info.Mode().IsRegular() {
			return "", fmt.Errorf("refusing to replace %s", path)
		}
		data, err := os.ReadFile(path)
		if err != nil {
			return "", err
		}
		// Only replace our own unchanged file. If Kovaak's or the user has
		// modified it, ask for another name rather than discarding edits.
		var old localPlaylist
		if json.Unmarshal(data, &old) != nil || old.Name != playlist.Name {
			return "", fmt.Errorf("playlist %q already exists, choose another name", playlist.Name)
		}
		original, err := encodePlaylist(old)
		if err != nil || !bytes.Equal(data, original) {
			return "", fmt.Errorf("playlist %q was edited, choose another name", playlist.Name)
		}
	} else if !errors.Is(err, fs.ErrNotExist) {
		return "", err
	}
	data, err := encodePlaylist(playlist)
	if err != nil {
		return "", err
	}
	if err := atomicfile.Write(path, data, 0644); err != nil {
		return "", err
	}
	return path, nil
}
