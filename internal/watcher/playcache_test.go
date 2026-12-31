package watcher

import (
	"testing"
)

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
