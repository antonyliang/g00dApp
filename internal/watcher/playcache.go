package watcher

import (
	"encoding/json"
	"errors"
	"sort"

	"g00dApp/internal/models"
	"g00dApp/internal/parser"
)

// errSchemaMismatch signals that a decoded cache uses a different schema version
// than the running build, so it must be discarded and re-parsed.
var errSchemaMismatch = errors.New("play cache schema version mismatch")

// playCacheFileName is the on-disk summary cache, stored alongside benchmarks.json
// in ~/.g00dApp/cache. It lets warm starts skip re-parsing unchanged play files.
const playCacheFileName = "plays.json"

// playCacheSchemaVersion guards derived-value staleness. The cache stores the
// AUGMENTED stats produced by augmentStats, so any change to augmentStats' output
// (new/renamed/re-derived fields) makes previously cached entries wrong.
//
// BUMP THIS whenever augmentStats changes what it writes into the stats map. On a
// mismatch the whole cache is discarded and every file is re-parsed from disk.
//
// Version 2: cm/360 is 0 for runs recorded in another scale, not a conversion.
const playCacheSchemaVersion = 2

// playCacheEntry is a trimmed, already-augmented summary of a single parsed play
// file. It omits the heavy Events table. ModTime (unix nanos)
// is the freshness key — a file whose current modtime differs is re-parsed.
type playCacheEntry struct {
	FilePath string         `json:"filePath"`
	FileName string         `json:"fileName"`
	Stats    map[string]any `json:"stats"`
	ModTime  int64          `json:"modTime"`
	// Older v2 entries lack event-derived timing. Never infer it from Duration.
	Training *trainingRun `json:"training,omitempty"`
}

// playCacheFile is the serialized shape of plays.json.
type playCacheFile struct {
	SchemaVersion int              `json:"schemaVersion"`
	Entries       []playCacheEntry `json:"entries"`
}

// recordToEntry projects a parsed record onto its trimmed cache summary. Pure.
func recordToEntry(rec models.ScenarioRecord, modNanos int64) playCacheEntry {
	var training *trainingRun
	if info, err := parser.ParseFilename(rec.FileName); err == nil {
		run := summarizeRun(info, modNanos, rec.Stats, rec.Events)
		training = &run
	}
	return playCacheEntry{
		Training: training,
		FilePath: rec.FilePath,
		FileName: rec.FileName,
		Stats:    rec.Stats,
		ModTime:  modNanos,
	}
}

// entryFresh reports whether a cache entry still matches the file's current
// modtime. A zero modtime (stat failed / never recorded) is never fresh. Pure.
func entryFresh(e playCacheEntry, modNanos int64) bool {
	return modNanos != 0 && e.ModTime == modNanos
}

// mapFromFile validates a decoded cache file and keys its entries by file path.
// ok is false when the schema version does not match the current one, which is
// the signal to discard the cache. Pure.
func mapFromFile(pf playCacheFile) (m map[string]playCacheEntry, ok bool) {
	if pf.SchemaVersion != playCacheSchemaVersion {
		return nil, false
	}
	out := make(map[string]playCacheEntry, len(pf.Entries))
	for _, e := range pf.Entries {
		out[e.FilePath] = e
	}
	return out, true
}

// marshalPlayCache serializes entries into the on-disk plays.json shape. Pure.
func marshalPlayCache(entries []playCacheEntry) ([]byte, error) {
	return json.Marshal(playCacheFile{
		SchemaVersion: playCacheSchemaVersion,
		Entries:       entries,
	})
}

// parsePlayCache deserializes and validates plays.json bytes. It returns an error
// on malformed JSON or a schema-version mismatch, so any failure collapses to the
// single "treat the cache as empty" path. Pure.
func parsePlayCache(data []byte) (map[string]playCacheEntry, error) {
	var pf playCacheFile
	if err := json.Unmarshal(data, &pf); err != nil {
		return nil, err
	}
	m, ok := mapFromFile(pf)
	if !ok {
		return nil, errSchemaMismatch
	}
	return m, nil
}

// boundedEntries flattens the cache map into a deterministic, newest-first slice,
// pruned to at most limit entries when limit > 0. A non-positive limit means
// "parse all" (the scan sets no bound), so everything is kept. Pure: the input map
// is not mutated. Newest-first ordering matches the newest-N set the startup scan
// selects, so persisting this slice prunes the cache to the same bound the scan
// enforces.
func boundedEntries(m map[string]playCacheEntry, limit int) []playCacheEntry {
	entries := make([]playCacheEntry, 0, len(m))
	for _, e := range m {
		entries = append(entries, e)
	}
	sort.Slice(entries, func(i, j int) bool {
		if entries[i].ModTime != entries[j].ModTime {
			return entries[i].ModTime > entries[j].ModTime
		}
		// Stable tiebreak so output is deterministic for equal modtimes.
		return entries[i].FilePath < entries[j].FilePath
	})
	if limit > 0 && len(entries) > limit {
		entries = entries[:limit]
	}
	return entries
}
