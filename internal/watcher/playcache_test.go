package watcher

import (
	"reflect"
	"testing"

	"g00dApp/internal/models"
)

func sampleEntries() []playCacheEntry {
	return []playCacheEntry{
		{
			FilePath: "/stats/a Stats.csv",
			FileName: "a Stats.csv",
			Stats:    map[string]any{"Score": 100.0, "Accuracy": 0.9},
			ModTime:  1000,
		},
		{
			FilePath: "/stats/b Stats.csv",
			FileName: "b Stats.csv",
			Stats:    map[string]any{"Score": 200.0, "Accuracy": 0.8},
			ModTime:  2000,
		},
	}
}

// TestPlayCacheRoundTrip is the core behavioral guarantee: entries written by
// marshalPlayCache come back byte-for-byte equal (as a keyed map) via
// parsePlayCache. JSON round-trips numbers as float64, and the sample uses
// float64 values, so DeepEqual holds.
func TestPlayCacheRoundTrip(t *testing.T) {
	entries := sampleEntries()

	data, err := marshalPlayCache(entries)
	if err != nil {
		t.Fatalf("marshalPlayCache: %v", err)
	}

	got, err := parsePlayCache(data)
	if err != nil {
		t.Fatalf("parsePlayCache: %v", err)
	}

	want := map[string]playCacheEntry{
		entries[0].FilePath: entries[0],
		entries[1].FilePath: entries[1],
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("round-trip mismatch:\n got  %#v\n want %#v", got, want)
	}
}

// TestParsePlayCache_VersionMismatch: a payload whose schema version differs from
// the running build must be rejected (the whole cache is then discarded).
func TestParsePlayCache_VersionMismatch(t *testing.T) {
	// A syntactically valid file with the wrong version.
	data := []byte(`{"schemaVersion": 999999, "entries": [{"filePath":"/x","fileName":"x","modTime":1}]}`)

	if _, err := parsePlayCache(data); err == nil {
		t.Fatal("expected version mismatch to be rejected, got nil error")
	}
}

// TestParsePlayCache_Corrupt: malformed JSON must surface as an error so callers
// collapse to the "treat cache as empty" path.
func TestParsePlayCache_Corrupt(t *testing.T) {
	for _, data := range [][]byte{
		[]byte("not json at all"),
		[]byte("{"),
		[]byte(`{"schemaVersion": 1, "entries": "should-be-an-array"}`),
		nil,
	} {
		if _, err := parsePlayCache(data); err == nil {
			t.Fatalf("expected error for corrupt input %q, got nil", string(data))
		}
	}
}

// TestMapFromFile keys entries by path and enforces the schema version.
func TestMapFromFile(t *testing.T) {
	entries := sampleEntries()

	m, ok := mapFromFile(playCacheFile{SchemaVersion: playCacheSchemaVersion, Entries: entries})
	if !ok {
		t.Fatal("mapFromFile rejected a current-version file")
	}
	if len(m) != len(entries) {
		t.Fatalf("map size = %d, want %d", len(m), len(entries))
	}
	if got := m[entries[1].FilePath]; !reflect.DeepEqual(got, entries[1]) {
		t.Fatalf("entry keyed wrong: got %#v", got)
	}

	if _, ok := mapFromFile(playCacheFile{SchemaVersion: playCacheSchemaVersion + 1, Entries: entries}); ok {
		t.Fatal("mapFromFile accepted a mismatched schema version")
	}
}

// TestEntryFresh: freshness is exact modtime equality; a zero modtime (stat
// failed / never recorded) is never fresh.
func TestEntryFresh(t *testing.T) {
	e := playCacheEntry{ModTime: 4242}

	if !entryFresh(e, 4242) {
		t.Fatal("equal modtimes should be fresh")
	}
	if entryFresh(e, 4243) {
		t.Fatal("differing modtimes should not be fresh")
	}
	if entryFresh(e, 0) {
		t.Fatal("zero modtime should never be fresh")
	}
	if entryFresh(playCacheEntry{ModTime: 0}, 0) {
		t.Fatal("zero vs zero should not be fresh")
	}
}

// TestRecordToEntry trims a full record to the summary fields and drops the heavy
// Events payloads.
func TestRecordToEntry(t *testing.T) {
	rec := models.ScenarioRecord{
		FilePath: "/stats/z Stats.csv",
		FileName: "z Stats.csv",
		Stats:    map[string]any{"Score": 50.0},
		Events:   [][]string{{"Kill", "00:00:01"}},
	}

	got := recordToEntry(rec, 777)
	want := playCacheEntry{
		FilePath: "/stats/z Stats.csv",
		FileName: "z Stats.csv",
		Stats:    map[string]any{"Score": 50.0},
		ModTime:  777,
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("recordToEntry = %#v, want %#v", got, want)
	}
}

// TestBoundedEntries_Prune: with a positive limit, only the newest-N entries (by
// modtime) survive, ordered newest-first; the input map is never mutated.
func TestBoundedEntries_Prune(t *testing.T) {
	m := map[string]playCacheEntry{
		"/a": {FilePath: "/a", ModTime: 10},
		"/b": {FilePath: "/b", ModTime: 30},
		"/c": {FilePath: "/c", ModTime: 20},
	}

	got := boundedEntries(m, 2)
	if len(got) != 2 {
		t.Fatalf("limit=2 returned %d entries, want 2", len(got))
	}
	if got[0].FilePath != "/b" || got[1].FilePath != "/c" {
		t.Fatalf("expected newest-first [/b,/c], got [%s,%s]", got[0].FilePath, got[1].FilePath)
	}
	if len(m) != 3 {
		t.Fatal("boundedEntries mutated its input map")
	}
}

// TestBoundedEntries_NoLimit: a non-positive limit keeps every entry (parse-all).
func TestBoundedEntries_NoLimit(t *testing.T) {
	m := map[string]playCacheEntry{
		"/a": {FilePath: "/a", ModTime: 10},
		"/b": {FilePath: "/b", ModTime: 30},
		"/c": {FilePath: "/c", ModTime: 20},
	}

	if got := boundedEntries(m, 0); len(got) != 3 {
		t.Fatalf("limit=0 returned %d entries, want 3", len(got))
	}
	if got := boundedEntries(m, -1); len(got) != 3 {
		t.Fatalf("limit=-1 returned %d entries, want 3", len(got))
	}
}
