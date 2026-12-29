package benchmarks

import (
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"g00dApp/internal/benchmarks/evxlsync"
	"g00dApp/internal/models"
)

// The benchmark catalog in effect: the one embedded in the app, or one synced
// from evxl.app at runtime, which replaces it wholesale — benchmarks evxl.app
// no longer lists are dropped. Everything in this file is pure; the service
// does the fetching and file I/O.

const (
	catalogSourceBuiltIn = "built-in"
	catalogSourceEvxl    = "evxl"
)

// catalogState is one catalog, immutable once built: a sync or reset swaps in
// a new state rather than editing this one, so slices handed out by
// GetBenchmarks stay valid.
type catalogState struct {
	// raw is the catalog as a JSON array, kept for diffing against a sync.
	raw      []byte
	list     []models.Benchmark
	source   string
	syncedAt time.Time
}

func (c catalogState) status() models.CatalogStatus {
	return models.CatalogStatus{
		Source:   c.source,
		SyncedAt: formatSyncedAt(c.syncedAt),
		Count:    len(c.list),
	}
}

// syncedCatalogFile is the on-disk form of a catalog synced from evxl.app.
type syncedCatalogFile struct {
	SyncedAt time.Time `json:"syncedAt"`
	// Source is the evxl.app script the list was extracted from.
	Source     string          `json:"source"`
	Benchmarks json.RawMessage `json:"benchmarks"`
}

// builtInCatalog decodes the catalog embedded in the app.
func builtInCatalog(raw []byte) (catalogState, error) {
	if len(raw) == 0 {
		return catalogState{}, errors.New("embedded benchmarks data is empty")
	}
	list, err := decodeCatalog(raw)
	if err != nil {
		return catalogState{}, fmt.Errorf("failed to parse embedded benchmarks: %w", err)
	}
	return catalogState{raw: raw, list: list, source: catalogSourceBuiltIn}, nil
}

// syncedCatalog decodes a synced catalog file, holding it to the same bar a
// fresh sync must clear (see validateCatalog).
func syncedCatalog(data []byte, minCount int) (catalogState, error) {
	var f syncedCatalogFile
	if err := json.Unmarshal(data, &f); err != nil {
		return catalogState{}, fmt.Errorf("decode synced catalog: %w", err)
	}
	list, err := decodeCatalog(f.Benchmarks)
	if err != nil {
		return catalogState{}, err
	}
	if err := validateCatalog(list, minCount); err != nil {
		return catalogState{}, err
	}
	return catalogState{raw: f.Benchmarks, list: list, source: catalogSourceEvxl, syncedAt: f.SyncedAt}, nil
}

// fetchedCatalog validates the entries fetched from evxl.app and returns the
// state they would put in effect plus the file that persists it.
func fetchedCatalog(entries []evxlsync.Entry, source string, at time.Time, minCount int) (catalogState, []byte, error) {
	raw, err := evxlsync.Format(entries)
	if err != nil {
		return catalogState{}, nil, err
	}
	list, err := decodeCatalog(raw)
	if err != nil {
		return catalogState{}, nil, err
	}
	if err := validateCatalog(list, minCount); err != nil {
		return catalogState{}, nil, err
	}
	file, err := json.MarshalIndent(syncedCatalogFile{SyncedAt: at, Source: source, Benchmarks: raw}, "", "  ")
	if err != nil {
		return catalogState{}, nil, err
	}
	return catalogState{raw: raw, list: list, source: catalogSourceEvxl, syncedAt: at}, file, nil
}

func decodeCatalog(raw []byte) ([]models.Benchmark, error) {
	var list []models.Benchmark
	if err := json.Unmarshal(raw, &list); err != nil {
		return nil, fmt.Errorf("decode benchmarks: %w", err)
	}
	return list, nil
}

// minSyncedCount is the fewest benchmarks a synced catalog may hold: half the
// built-in catalog, rounded up. A list that much shorter is far likelier a broken
// extraction than evxl.app retiring half its benchmarks, and accepting it
// would wipe them from the app.
func minSyncedCount(builtIn int) int {
	return (builtIn + 1) / 2
}

// validateCatalog rejects a catalog that could not have come from a healthy
// evxl.app: too few benchmarks, or a difficulty without the KovaaK's id every
// progress lookup is keyed by.
func validateCatalog(list []models.Benchmark, minCount int) error {
	if len(list) == 0 {
		return errors.New("the synced catalog is empty")
	}
	if len(list) < minCount {
		return fmt.Errorf("the synced catalog has only %d benchmarks (expected at least %d); keeping the current one", len(list), minCount)
	}
	for _, b := range list {
		if b.BenchmarkName == "" {
			return errors.New("the synced catalog has a benchmark with no name")
		}
		for _, d := range b.Difficulties {
			if d.KovaaksBenchmarkID <= 0 {
				return fmt.Errorf("benchmark %q difficulty %q has no KovaaK's benchmark id", b.BenchmarkName, d.DifficultyName)
			}
		}
	}
	return nil
}

// syncResult describes going from the catalog in effect, prev, to next.
func syncResult(prev, next catalogState) (models.CatalogSyncResult, error) {
	prevEntries, err := evxlsync.ParseEntries(prev.raw)
	if err != nil {
		return models.CatalogSyncResult{}, err
	}
	nextEntries, err := evxlsync.ParseEntries(next.raw)
	if err != nil {
		return models.CatalogSyncResult{}, err
	}
	summary, err := evxlsync.Diff(prevEntries, nextEntries)
	if err != nil {
		return models.CatalogSyncResult{}, err
	}
	changed := make([]string, 0, len(summary.Changed))
	for _, c := range summary.Changed {
		changed = append(changed, c.Name)
	}
	return models.CatalogSyncResult{
		Added:    nonNil(summary.Added),
		Changed:  changed,
		Removed:  nonNil(summary.Removed),
		Count:    len(next.list),
		SyncedAt: formatSyncedAt(next.syncedAt),
	}, nil
}

// nonNil keeps an empty list an empty JSON array rather than null.
func nonNil(names []string) []string {
	if names == nil {
		return []string{}
	}
	return names
}

func formatSyncedAt(t time.Time) string {
	if t.IsZero() {
		return ""
	}
	return t.UTC().Format(time.RFC3339)
}
