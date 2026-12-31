package watcher

import (
	"cmp"
	"maps"
	"slices"

	"g00dApp/internal/models"
)

// playCacheFileName is the on-disk summary cache, stored alongside benchmarks.json
// in ~/.g00dApp/cache. It lets warm starts skip re-parsing unchanged play files.
const playCacheFileName = "plays.json"

// playCacheSchemaVersion guards derived-value staleness.
//
// BUMP THIS whenever augmentStats or summarizeRun changes what it writes.
//
// Version 2: cm/360 is 0 for runs recorded in another scale, not a conversion.
// Version 3: every entry has a complete training summary.
const playCacheSchemaVersion = 3

// playCacheEntry is an already-augmented summary of a single parsed play file,
// without its kill events. ModTime (unix nanos) is the freshness key.
type playCacheEntry struct {
	FilePath string         `json:"filePath"`
	FileName string         `json:"fileName"`
	Stats    map[string]any `json:"stats"`
	ModTime  int64          `json:"modTime"`
	Training trainingRun    `json:"training"`
}

func (e playCacheEntry) record() models.ScenarioRecord {
	return models.ScenarioRecord{FilePath: e.FilePath, FileName: e.FileName, Stats: maps.Clone(e.Stats)}
}

// playCacheFile is the serialized shape of plays.json and of each history file.
type playCacheFile struct {
	SchemaVersion int              `json:"schemaVersion"`
	Entries       []playCacheEntry `json:"entries"`
}

// entryFresh reports whether a cache entry still matches the file's current
// modtime. A zero modtime (stat failed / never recorded) is never fresh. Pure.
func entryFresh(e playCacheEntry, modNanos int64) bool {
	return modNanos != 0 && e.ModTime == modNanos
}

func byPath(entries []playCacheEntry) map[string]playCacheEntry {
	out := make(map[string]playCacheEntry, len(entries))
	for _, e := range entries {
		out[e.FilePath] = e
	}
	return out
}

// boundedEntries lists the cache newest-first, with ties in path order, keeping at
// most limit entries when limit > 0. Pure.
func boundedEntries(m map[string]playCacheEntry, limit int) []playCacheEntry {
	entries := slices.SortedFunc(maps.Values(m), func(a, b playCacheEntry) int {
		return cmp.Or(cmp.Compare(b.ModTime, a.ModTime), cmp.Compare(a.FilePath, b.FilePath))
	})
	if limit > 0 && len(entries) > limit {
		return entries[:limit]
	}
	return entries
}
