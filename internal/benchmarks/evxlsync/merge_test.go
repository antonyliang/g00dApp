package evxlsync

import (
	"encoding/json"
	"fmt"
	"slices"
	"strings"
	"testing"
)

// entry builds a benchmark whose JSON carries a version marker, so tests can
// tell which side an entry came from.
func entry(name, version string) Entry {
	return Entry{Name: name, Raw: json.RawMessage(fmt.Sprintf(`{"benchmarkName":%q,"v":%q}`, name, version))}
}

func entries(version string, names ...string) []Entry {
	out := make([]Entry, len(names))
	for i, n := range names {
		out[i] = entry(n, version)
	}
	return out
}

// describe renders a list as "name@version" items for compact assertions.
func describe(list []Entry) []string {
	out := make([]string, len(list))
	for i, e := range list {
		var v struct{ V string }
		_ = json.Unmarshal(e.Raw, &v)
		out[i] = e.Name + "@" + v.V
	}
	return out
}

func TestSync(t *testing.T) {
	tests := []struct {
		name   string
		ours   []string
		theirs []string
		want   []string
	}{
		{"identical", []string{"A", "B"}, []string{"A", "B"}, []string{"A@evxl", "B@evxl"}},
		{"evxl additions in evxl order", []string{"A", "C"}, []string{"A", "B", "C", "D"},
			[]string{"A@evxl", "B@evxl", "C@evxl", "D@evxl"}},
		{"local-only kept after its previous neighbour", []string{"A", "X", "B"}, []string{"A", "N", "B"},
			[]string{"A@evxl", "X@ours", "N@evxl", "B@evxl"}},
		{"run of local-only entries stays together", []string{"A", "X", "Y", "B"}, []string{"A", "B"},
			[]string{"A@evxl", "X@ours", "Y@ours", "B@evxl"}},
		{"local-only first stays first", []string{"X", "A"}, []string{"N", "A"},
			[]string{"X@ours", "N@evxl", "A@evxl"}},
		{"local-only last stays after its neighbour", []string{"A", "X"}, []string{"A", "B"},
			[]string{"A@evxl", "X@ours", "B@evxl"}},
		{"empty local list", nil, []string{"A"}, []string{"A@evxl"}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			ours := entries("ours", tt.ours...)
			got := describe(Sync(ours, entries("evxl", tt.theirs...)))
			if !slices.Equal(got, tt.want) {
				t.Errorf("got %v, want %v", got, tt.want)
			}
			if !slices.Equal(entryNames(ours), tt.ours) && len(tt.ours) > 0 {
				t.Error("Sync modified its input")
			}
		})
	}
}

func TestSyncOnly(t *testing.T) {
	tests := []struct {
		name   string
		ours   []string
		theirs []string
		only   []string
		want   []string
	}{
		{"replaces in place", []string{"A", "B", "C"}, []string{"C", "B", "A"}, []string{"B"},
			[]string{"A@ours", "B@evxl", "C@ours"}},
		{"inserts after nearest preceding shared entry", []string{"A", "B", "C"}, []string{"A", "B", "M", "N", "C"},
			[]string{"N"}, []string{"A@ours", "B@ours", "N@evxl", "C@ours"}},
		{"several new entries keep evxl order", []string{"A", "C"}, []string{"A", "M", "N", "C"},
			[]string{"N", "M"}, []string{"A@ours", "M@evxl", "N@evxl", "C@ours"}},
		{"no preceding shared entry inserts first", []string{"A"}, []string{"N", "A"}, []string{"N"},
			[]string{"N@evxl", "A@ours"}},
		{"untouched without names", []string{"A"}, []string{"A"}, nil, []string{"A@ours"}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			ours := entries("ours", tt.ours...)
			got, err := SyncOnly(ours, entries("evxl", tt.theirs...), tt.only)
			if err != nil {
				t.Fatal(err)
			}
			if d := describe(got); !slices.Equal(d, tt.want) {
				t.Errorf("got %v, want %v", d, tt.want)
			}
			if d := describe(ours); !slices.Equal(d, describe(entries("ours", tt.ours...))) {
				t.Errorf("SyncOnly modified its input: %v", d)
			}
		})
	}
}

func TestSyncOnlyUnknownName(t *testing.T) {
	_, err := SyncOnly(entries("ours", "A"), entries("evxl", "A"), []string{"Nope"})
	if err == nil || !strings.Contains(err.Error(), `"Nope" is not on evxl.app`) {
		t.Errorf("err = %v", err)
	}
}

func TestLocalOnly(t *testing.T) {
	got := LocalOnly(entries("ours", "A", "X", "B", "Y"), entries("evxl", "B", "A"))
	if want := []string{"X", "Y"}; !slices.Equal(got, want) {
		t.Errorf("got %v, want %v", got, want)
	}
}
