package benchmarks

import (
	"fmt"
	"slices"
	"strings"
	"testing"
	"time"

	"g00dApp/internal/benchmarks/evxlsync"
	"g00dApp/internal/models"
)

// benchJSON renders a one-difficulty benchmark entry.
func benchJSON(name string, id int, color string) string {
	return fmt.Sprintf(`{"benchmarkName":%q,"abbreviation":"T","color":%q,"difficulties":[{"difficultyName":"All","kovaaksBenchmarkId":%d}]}`, name, color, id)
}

func catalogJSON(entries ...string) []byte {
	return []byte("[" + strings.Join(entries, ",") + "]")
}

func names(list []models.Benchmark) []string {
	out := make([]string, len(list))
	for i, b := range list {
		out[i] = b.BenchmarkName
	}
	return out
}

func TestValidateCatalog(t *testing.T) {
	ok := models.Benchmark{BenchmarkName: "A", Difficulties: []models.BenchmarkDifficulty{{DifficultyName: "All", KovaaksBenchmarkID: 1}}}
	noID := models.Benchmark{BenchmarkName: "B", Difficulties: []models.BenchmarkDifficulty{{DifficultyName: "Hard"}}}
	noName := models.Benchmark{Difficulties: []models.BenchmarkDifficulty{{KovaaksBenchmarkID: 2}}}
	cases := []struct {
		name     string
		list     []models.Benchmark
		minCount int
		wantErr  string
	}{
		{"healthy", []models.Benchmark{ok, ok}, 2, ""},
		{"empty", nil, 0, "empty"},
		{"drastically smaller", []models.Benchmark{ok}, 2, "only 1 benchmarks"},
		{"difficulty without id", []models.Benchmark{ok, noID}, 1, `"B" difficulty "Hard"`},
		{"benchmark without name", []models.Benchmark{noName}, 1, "no name"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			err := validateCatalog(c.list, c.minCount)
			if c.wantErr == "" {
				if err != nil {
					t.Fatalf("unexpected error: %v", err)
				}
				return
			}
			if err == nil || !strings.Contains(err.Error(), c.wantErr) {
				t.Fatalf("error = %v, want one containing %q", err, c.wantErr)
			}
		})
	}
}

func TestMinSyncedCount(t *testing.T) {
	cases := map[int]int{135: 68, 134: 67, 3: 2, 1: 1, 0: 0}
	for builtIn, want := range cases {
		if got := minSyncedCount(builtIn); got != want {
			t.Fatalf("minSyncedCount(%d) = %d, want %d", builtIn, got, want)
		}
	}
}

func TestBuiltInCatalog(t *testing.T) {
	c, err := builtInCatalog(catalogJSON(benchJSON("A", 1, "#fff")))
	if err != nil {
		t.Fatal(err)
	}
	if got := c.status(); got != (models.CatalogStatus{Source: "built-in", Count: 1}) {
		t.Fatalf("status = %+v", got)
	}
	if _, err := builtInCatalog(nil); err == nil {
		t.Fatal("empty embedded data: want an error")
	}
}

func TestFetchedCatalogRoundTripsThroughSyncedFile(t *testing.T) {
	entries, err := evxlsync.ParseEntries(catalogJSON(benchJSON("A", 1, "#fff"), benchJSON("B", 2, "#000")))
	if err != nil {
		t.Fatal(err)
	}
	at := time.Date(2026, 10, 24, 12, 0, 0, 0, time.UTC)
	state, file, err := fetchedCatalog(entries, "/_app/chunk.js", at, 1)
	if err != nil {
		t.Fatal(err)
	}
	if got := names(state.list); !slices.Equal(got, []string{"A", "B"}) {
		t.Fatalf("names = %v", got)
	}

	reloaded, err := syncedCatalog(file, 1)
	if err != nil {
		t.Fatal(err)
	}
	want := models.CatalogStatus{Source: "evxl", SyncedAt: "2026-10-24T12:00:00Z", Count: 2}
	if got := reloaded.status(); got != want {
		t.Fatalf("status = %+v, want %+v", got, want)
	}
}

func TestFetchedCatalogRejectsAShrunkenList(t *testing.T) {
	entries, err := evxlsync.ParseEntries(catalogJSON(benchJSON("A", 1, "#fff")))
	if err != nil {
		t.Fatal(err)
	}
	if _, _, err := fetchedCatalog(entries, "", time.Now(), 2); err == nil {
		t.Fatal("want an error for a list below the minimum")
	}
}

func TestSyncedCatalogRejectsCorruptFiles(t *testing.T) {
	for name, data := range map[string]string{
		"not JSON":       "{",
		"no benchmarks":  `{"syncedAt":"2026-10-24T12:00:00Z","benchmarks":[]}`,
		"bad benchmarks": `{"syncedAt":"2026-10-24T12:00:00Z","benchmarks":{"x":1}}`,
	} {
		t.Run(name, func(t *testing.T) {
			if _, err := syncedCatalog([]byte(data), 1); err == nil {
				t.Fatal("want an error")
			}
		})
	}
}

func TestSyncResult(t *testing.T) {
	prev, err := builtInCatalog(catalogJSON(benchJSON("A", 1, "#fff"), benchJSON("C", 3, "#fff")))
	if err != nil {
		t.Fatal(err)
	}
	entries, err := evxlsync.ParseEntries(catalogJSON(benchJSON("A", 1, "#f00"), benchJSON("D", 4, "#fff")))
	if err != nil {
		t.Fatal(err)
	}
	at := time.Date(2026, 10, 24, 12, 0, 0, 0, time.UTC)
	next, _, err := fetchedCatalog(entries, "", at, 1)
	if err != nil {
		t.Fatal(err)
	}

	got, err := syncResult(prev, next)
	if err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(got.Added, []string{"D"}) || !slices.Equal(got.Changed, []string{"A"}) ||
		!slices.Equal(got.Removed, []string{"C"}) || got.Count != 2 || got.SyncedAt != "2026-10-24T12:00:00Z" {
		t.Fatalf("result = %+v", got)
	}
}

func TestSyncResultOfAnUnchangedCatalogHasEmptyLists(t *testing.T) {
	raw := catalogJSON(benchJSON("A", 1, "#fff"))
	prev, err := builtInCatalog(raw)
	if err != nil {
		t.Fatal(err)
	}
	got, err := syncResult(prev, prev)
	if err != nil {
		t.Fatal(err)
	}
	// Empty arrays, not nil: they reach the frontend as JSON.
	if got.Added == nil || got.Changed == nil || got.Removed == nil {
		t.Fatalf("result = %#v, want non-nil empty lists", got)
	}
}
