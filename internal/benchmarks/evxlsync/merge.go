package evxlsync

import (
	"fmt"
	"slices"
)

// Sync returns evxl's catalog in evxl's order with local-only entries kept:
// each is placed right after the entry that preceded it locally, or first if
// it was first. Use evxl's list as-is to drop local-only entries instead.
func Sync(ours, theirs []Entry) []Entry {
	shared := nameSet(theirs)
	// follower maps a name to the local-only entry right after it in ours;
	// "" stands for the start of the list (names are never empty).
	follower := make(map[string]Entry)
	for i, e := range ours {
		if _, ok := shared[e.Name]; !ok {
			follower[previousName(ours, i)] = e
		}
	}
	var chainAfter func(name string) []Entry
	chainAfter = func(name string) []Entry {
		f, ok := follower[name]
		if !ok {
			return nil
		}
		return append([]Entry{f}, chainAfter(f.Name)...)
	}

	out := chainAfter("")
	for _, t := range theirs {
		out = append(out, t)
		out = append(out, chainAfter(t.Name)...)
	}
	return out
}

// SyncOnly replaces or inserts just the named benchmarks from evxl, leaving
// every other local entry untouched. A benchmark new to the local list goes
// right after the nearest entry preceding it in evxl's order that is already
// present locally (or first if there is none). Names are applied in order, so
// several new neighbours keep evxl's relative order.
func SyncOnly(ours, theirs []Entry, names []string) ([]Entry, error) {
	out := slices.Clone(ours)
	for _, name := range names {
		next, err := syncOne(out, theirs, name)
		if err != nil {
			return nil, err
		}
		out = next
	}
	return out, nil
}

func syncOne(current, theirs []Entry, name string) ([]Entry, error) {
	ti := indexOf(theirs, name)
	if ti < 0 {
		return nil, fmt.Errorf("benchmark %q is not on evxl.app", name)
	}
	if ci := indexOf(current, name); ci >= 0 {
		out := slices.Clone(current)
		out[ci] = theirs[ti]
		return out, nil
	}
	return slices.Insert(slices.Clone(current), insertionPoint(current, theirs[:ti]), theirs[ti]), nil
}

// insertionPoint is the index just after the last of preceding (in evxl's
// order) that exists in current, or 0 if none does.
func insertionPoint(current, preceding []Entry) int {
	for j := len(preceding) - 1; j >= 0; j-- {
		if ci := indexOf(current, preceding[j].Name); ci >= 0 {
			return ci + 1
		}
	}
	return 0
}

// LocalOnly returns the names of entries in ours that evxl doesn't have, in
// local order.
func LocalOnly(ours, theirs []Entry) []string {
	shared := nameSet(theirs)
	var out []string
	for _, e := range ours {
		if _, ok := shared[e.Name]; !ok {
			out = append(out, e.Name)
		}
	}
	return out
}

func previousName(entries []Entry, i int) string {
	if i == 0 {
		return ""
	}
	return entries[i-1].Name
}

func indexOf(entries []Entry, name string) int {
	return slices.IndexFunc(entries, func(e Entry) bool { return e.Name == name })
}

func nameSet(entries []Entry) map[string]struct{} {
	set := make(map[string]struct{}, len(entries))
	for _, e := range entries {
		set[e.Name] = struct{}{}
	}
	return set
}
