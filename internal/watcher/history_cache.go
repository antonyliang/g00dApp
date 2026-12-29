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
	var data playCacheFile
	if w.cacheSvc != nil {
		if err := w.cacheSvc.Load(file, &data); err == nil {
			if entries, ok := mapFromFile(data); ok {
				return entries
			}
		} else if !os.IsNotExist(err) {
			w.warnf("history cache unreadable: %v", err)
		}
	}
	return make(map[string]playCacheEntry)
}

type historyRequest struct {
	path    string
	modTime int64
}

type historyPurpose int

const (
	forHistory historyPurpose = iota // Keep active histories in memory between plays.
	forTotals                        // Require timing, then release the full stats after summarizing.
)

// Serialize read/merge/write for overlapping requests. A limited last-scores
// request must preserve older cached plays. Statistics also uses this path.
func (w *Watcher) historyEntries(file string, files []historyRequest, purpose historyPurpose) map[string]playCacheEntry {
	w.historyMu.Lock()
	defer w.historyMu.Unlock()
	w.ensurePlayCacheLoaded()
	entries := w.loadHistory(file)
	if purpose == forHistory {
		if w.histories == nil {
			w.histories = make(map[string]map[string]playCacheEntry)
		}
		w.histories[file] = entries
	}
	dirty := false
	var missing []historyRequest
	for _, f := range files {
		if e, ok := entries[f.path]; ok && entryFresh(e, f.modTime) && e.Stats != nil && (purpose == forHistory || e.Training != nil) {
			continue
		}
		delete(entries, f.path)
		if e, ok := w.cachedPlay(f.path, f.modTime); ok && (purpose == forHistory || e.Training != nil) {
			entries[f.path] = e
			dirty = true
			continue
		}
		missing = append(missing, f)
	}
	// Bound event-table memory even for scenarios with thousands of runs.
	for len(missing) > 0 {
		n := min(len(missing), 64)
		batch := make([]parseJob, n)
		out := make([]*models.ScenarioRecord, n)
		for i := range batch {
			batch[i] = parseJob{idx: i, path: missing[i].path}
		}
		w.parseInParallelContext(context.Background(), batch, out)
		for i, rec := range out {
			if rec != nil {
				path := batch[i].path
				entries[path] = recordToEntry(*rec, missing[i].modTime)
				dirty = true
			}
		}
		missing = missing[n:]
	}
	if dirty && w.cacheSvc != nil {
		data := playCacheFile{SchemaVersion: playCacheSchemaVersion, Entries: boundedEntries(entries, 0)}
		if err := w.cacheSvc.Save(file, data); err != nil {
			w.warnf("failed to save history: %v", err)
		}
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
	groups := make(map[string][]historyRequest)
	for _, m := range matches {
		if fi, err := os.Stat(m.path); err == nil {
			file := historyFile(filepath.Dir(m.path), m.info.ScenarioName)
			groups[file] = append(groups[file], historyRequest{m.path, fi.ModTime().UnixNano()})
		}
	}
	found := make(map[string]playCacheEntry, len(matches))
	for file, requests := range groups {
		maps.Copy(found, w.historyEntries(file, requests, forHistory))
	}
	records := make([]models.ScenarioRecord, 0, len(found))
	for _, m := range matches {
		if e, ok := found[m.path]; ok {
			records = append(records, models.ScenarioRecord{FileName: filepath.Base(m.path), FilePath: m.path, Stats: cloneStats(e.Stats)})
		}
	}
	return records
}
