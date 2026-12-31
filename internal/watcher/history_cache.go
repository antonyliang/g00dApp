package watcher

import (
	"context"
	"crypto/sha256"
	"fmt"
	"maps"
	"os"
	"path/filepath"

	"g00dApp/internal/models"
)

// Keep histories separate by scenario so opening one doesn't load every play
// into memory or rewrite the whole library when a new score arrives.
func historyFile(dir, name string) string {
	return fmt.Sprintf("history/%x.json", sha256.Sum256([]byte(dir+"\x00"+name)))
}

// Call with historyMu held. Filenames come from the current directory listing,
// never from disk cache contents. Deleted files therefore cannot appear in results.
func (w *Watcher) loadHistory(file string) map[string]playCacheEntry {
	if entries := w.histories[file]; entries != nil {
		return entries
	}
	return w.readPlays(file)
}

// statsPath is a stats file and the modtime it was listed with.
type statsPath struct {
	path    string
	modTime int64
}

// Serialize read/merge/write for overlapping requests. A limited last-scores
// request must preserve older cached plays. Statistics also uses this path.
func (w *Watcher) historyEntries(file string, files []statsPath, keep bool) map[string]playCacheEntry {
	w.historyMu.Lock()
	defer w.historyMu.Unlock()
	entries := w.loadHistory(file)
	if keep {
		if w.histories == nil {
			w.histories = make(map[string]map[string]playCacheEntry)
		}
		w.histories[file] = entries
	}
	dirty := false
	var missing []statsPath
	for _, f := range files {
		if e, ok := entries[f.path]; ok && entryFresh(e, f.modTime) {
			continue
		}
		delete(entries, f.path)
		if e, ok := w.cachedPlay(f.path, f.modTime); ok {
			entries[f.path] = e
			dirty = true
			continue
		}
		missing = append(missing, f)
	}
	for _, play := range w.parsePlays(context.Background(), missing) {
		if play != nil {
			entries[play.FilePath] = *play
			dirty = true
		}
	}
	if dirty {
		w.writePlays(file, boundedEntries(entries, 0))
	}
	selected := make(map[string]playCacheEntry, len(files))
	for _, f := range files {
		if e, ok := entries[f.path]; ok {
			selected[f.path] = e
		}
	}
	return selected
}

func (w *Watcher) readHistory(matches []scenarioFile) []models.ScenarioRecord {
	groups := make(map[string][]statsPath)
	for _, m := range matches {
		if fi, err := os.Stat(m.path); err == nil {
			file := historyFile(filepath.Dir(m.path), m.info.ScenarioName)
			groups[file] = append(groups[file], statsPath{m.path, fi.ModTime().UnixNano()})
		}
	}
	found := make(map[string]playCacheEntry, len(matches))
	for file, requests := range groups {
		maps.Copy(found, w.historyEntries(file, requests, true))
	}
	records := make([]models.ScenarioRecord, 0, len(found))
	for _, m := range matches {
		if e, ok := found[m.path]; ok {
			records = append(records, e.record())
		}
	}
	return records
}
