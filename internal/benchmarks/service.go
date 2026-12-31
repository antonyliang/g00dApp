package benchmarks

import (
	"bytes"
	"context"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"math"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"time"

	"g00dApp/internal/atomicfile"
	"g00dApp/internal/benchmarks/evxlsync"
	"g00dApp/internal/cache"
	"g00dApp/internal/constants"
	"g00dApp/internal/models"
	"g00dApp/internal/settings"
	"g00dApp/internal/util"
)

//go:embed benchmarks_data.json
var embeddedBenchmarks []byte

// Service manages benchmark data and progress tracking.
type Service struct {
	mu                sync.Mutex
	progressCache     map[int]models.BenchmarkProgress
	scenarioIndex     map[string][]int // util.NormalizeScenarioKey -> benchmark IDs
	onProgressUpdated func(int, models.BenchmarkProgress)
	settingsSvc       *settings.Service
	cacheSvc          *cache.Service

	// The catalog has its own lock, so code holding mu may call GetBenchmarks.
	catalogMu  sync.Mutex
	builtIn    *catalogState // decoded on first use
	catalog    *catalogState // in effect; nil until loaded
	catalogErr error
	// syncMu serialises syncs, so two clicks cannot race a write of the file.
	syncMu sync.Mutex
	// embedded is the built-in catalog; a field so tests can supply their own.
	embedded []byte
	// catalogPath is where a synced catalog is persisted; "" disables syncing.
	catalogPath string
	siteURL     string
	apiURL      string
	httpClient  *http.Client
}

// NewService creates a new benchmark service.
func NewService(settingsSvc *settings.Service, cacheSvc *cache.Service) *Service {
	s := &Service{
		progressCache: make(map[int]models.BenchmarkProgress),
		scenarioIndex: make(map[string][]int),
		settingsSvc:   settingsSvc,
		cacheSvc:      cacheSvc,
		embedded:      embeddedBenchmarks,
		catalogPath:   syncedCatalogPath(),
		siteURL:       constants.EvxlSiteURL,
		apiURL:        constants.EvxlAPIURL,
		httpClient:    evxlsync.NewClient(),
	}
	// Register cache clear callback
	cacheSvc.RegisterOnClear(func() {
		s.mu.Lock()
		defer s.mu.Unlock()
		s.resetProgressLocked()
	})
	return s
}

// ForgetProgress drops all progress, in memory and on disk. Call it after the saved
// Steam ID changes: the scores belong to the previous account, and merging would
// otherwise keep the higher ones.
func (s *Service) ForgetProgress() error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.resetProgressLocked()
	return s.cacheSvc.Delete(constants.BenchmarksCacheFileName)
}

func (s *Service) resetProgressLocked() {
	s.progressCache = make(map[int]models.BenchmarkProgress)
	s.scenarioIndex = make(map[string][]int)
}

// SetOnProgressUpdated sets the callback for when progress is updated.
func (s *Service) SetOnProgressUpdated(cb func(int, models.BenchmarkProgress)) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.onProgressUpdated = cb
}

// GetBenchmarks returns the list of available benchmarks: the catalog synced
// from evxl.app when there is one, otherwise the built-in catalog.
func (s *Service) GetBenchmarks() ([]models.Benchmark, error) {
	s.catalogMu.Lock()
	defer s.catalogMu.Unlock()
	if err := s.ensureCatalogLocked(); err != nil {
		return nil, err
	}
	return s.catalog.list, nil
}

// CatalogStatus says which catalog is in effect.
func (s *Service) CatalogStatus() (models.CatalogStatus, error) {
	s.catalogMu.Lock()
	defer s.catalogMu.Unlock()
	if err := s.ensureCatalogLocked(); err != nil {
		return models.CatalogStatus{}, err
	}
	return s.catalog.status(), nil
}

// SyncCatalog downloads evxl.app's benchmark catalog and puts it in effect in
// place of the current one, persisting it across restarts. Benchmarks evxl.app
// no longer lists are dropped. A catalog that fails validation is rejected and
// the current one stays in effect.
func (s *Service) SyncCatalog(ctx context.Context) (models.CatalogSyncResult, error) {
	s.syncMu.Lock()
	defer s.syncMu.Unlock()
	if s.catalogPath == "" {
		return models.CatalogSyncResult{}, errors.New("no config directory to keep a synced catalog in")
	}

	s.catalogMu.Lock()
	err := s.ensureCatalogLocked()
	prev, builtIn := s.catalog, s.builtIn
	s.catalogMu.Unlock()
	if err != nil {
		return models.CatalogSyncResult{}, err
	}

	fetched, err := evxlsync.FetchCatalog(ctx, s.httpClient, s.siteURL, s.apiURL)
	if err != nil {
		return models.CatalogSyncResult{}, fmt.Errorf("fetch the catalog from evxl.app: %w", err)
	}
	for _, w := range fetched.Warnings {
		log.Printf("benchmarks: sync: %s", w)
	}
	next, file, err := fetchedCatalog(fetched.Entries, fetched.Source, time.Now(), minSyncedCount(len(builtIn.list)))
	if err != nil {
		return models.CatalogSyncResult{}, err
	}
	result, err := syncResult(*prev, next)
	if err != nil {
		return models.CatalogSyncResult{}, err
	}
	if err := writeFileAtomic(s.catalogPath, file); err != nil {
		return models.CatalogSyncResult{}, fmt.Errorf("save the synced catalog: %w", err)
	}

	s.catalogMu.Lock()
	s.catalog = &next
	s.catalogMu.Unlock()
	return result, nil
}

// ResetCatalog deletes the synced catalog and puts the built-in one back in effect.
func (s *Service) ResetCatalog() error {
	s.syncMu.Lock()
	defer s.syncMu.Unlock()
	if s.catalogPath != "" {
		if err := os.Remove(s.catalogPath); err != nil && !os.IsNotExist(err) {
			return err
		}
	}
	s.catalogMu.Lock()
	defer s.catalogMu.Unlock()
	if err := s.ensureCatalogLocked(); err != nil {
		return err
	}
	s.catalog = s.builtIn
	return nil
}

// ensureCatalogLocked loads the catalog on first use: the synced file when it
// exists and holds a valid catalog, the built-in one otherwise. A synced file
// that cannot be used is reported and left on disk; the next sync replaces it.
func (s *Service) ensureCatalogLocked() error {
	if s.catalog != nil || s.catalogErr != nil {
		return s.catalogErr
	}
	builtIn, err := builtInCatalog(s.embedded)
	if err != nil {
		s.catalogErr = err
		return err
	}
	s.builtIn = &builtIn
	s.catalog = &builtIn
	if s.catalogPath == "" {
		return nil
	}
	data, err := os.ReadFile(s.catalogPath)
	if err != nil {
		if !os.IsNotExist(err) {
			log.Printf("benchmarks: using the built-in catalog: %v", err)
		}
		return nil
	}
	synced, err := syncedCatalog(data, minSyncedCount(len(builtIn.list)))
	if err != nil {
		log.Printf("benchmarks: ignoring %s, using the built-in catalog: %v", s.catalogPath, err)
		return nil
	}
	s.catalog = &synced
	return nil
}

func syncedCatalogPath() string {
	dir, err := settings.GetConfigDir()
	if err != nil {
		return ""
	}
	return filepath.Join(dir, constants.SyncedCatalogFileName)
}

// writeFileAtomic writes data to path via a temporary file in the same
// directory and a rename, so a crash mid-write cannot leave a torn catalog.
func writeFileAtomic(path string, data []byte) error {
	return atomicfile.Write(path, data, 0o644)
}

// RefreshBenchmarkProgress fetches one benchmark's progress and publishes it.
func (s *Service) RefreshBenchmarkProgress(id int) (models.BenchmarkProgress, error) {
	fetched, err := s.fetchProgress(id)
	if err != nil {
		return models.BenchmarkProgress{}, err
	}
	s.mu.Lock()
	s.ensureProgressLocked()
	progress, err := s.storeFetchedLocked(id, fetched)
	if err != nil {
		s.mu.Unlock()
		return models.BenchmarkProgress{}, err
	}
	s.rebuildScenarioIndexLocked()
	_ = s.saveCacheLocked()
	cb := s.onProgressUpdated
	s.mu.Unlock()
	if cb != nil {
		cb(id, cloneProgress(progress))
	}
	return cloneProgress(progress), nil
}

// fetchedProgress is remote progress and the Steam ID it was requested for.
type fetchedProgress struct {
	steamID  string
	progress models.BenchmarkProgress
}

func (s *Service) fetchProgress(id int) (fetchedProgress, error) {
	steamID := s.steamID()
	raw, err := s.playerProgressRaw(id, steamID)
	if err != nil {
		return fetchedProgress{}, err
	}
	progress, err := s.buildStructuredProgress(raw, id)
	return fetchedProgress{steamID, progress}, err
}

// steamID is the saved ID, or "" when there is none.
func (s *Service) steamID() string {
	return strings.TrimSpace(s.settingsSvc.Get().SteamIDOverride)
}

var errSteamIDChanged = errors.New("the Steam ID changed while its progress was loading")

// storeFetchedLocked merges in any locally-achieved higher scores, so a remote
// fetch that lags behind local play can never lower a score below the best the
// player has actually achieved (see CheckAndRefreshIfNeeded). It refuses progress
// fetched for a Steam ID that is no longer the saved one.
func (s *Service) storeFetchedLocked(id int, fetched fetchedProgress) (models.BenchmarkProgress, error) {
	if fetched.steamID != s.steamID() {
		return models.BenchmarkProgress{}, errSteamIDChanged
	}
	progress := fetched.progress
	if previous, ok := s.progressCache[id]; ok {
		progress, _ = withHigherScores(progress, scenarioScores(previous))
	}
	s.progressCache[id] = progress
	return progress, nil
}

// CheckAndRefreshIfNeeded updates cached benchmark progress when a freshly
// played scenario record beats the cached score.
//
// The cached score originates from the remote KovaaKs progress API, which lags
// behind local play by an unknown amount, so it cannot be relied on to reflect a
// run the moment it is played. We therefore treat the local record as the source
// of truth (as the Sessions tab does) and write the beaten score directly into
// the cache, recomputing the derived per-scenario fields. A
// later remote fetch reconciles ranks and never lowers a locally-achieved score
// (see storeFetchedLocked).
func (s *Service) CheckAndRefreshIfNeeded(rec models.ScenarioRecord) {
	scenarioName, ok := rec.Stats["Scenario"].(string)
	if !ok {
		return
	}
	scoreVal, ok := rec.Stats["Score"]
	if !ok {
		return
	}
	score := util.ToFloat(scoreVal)

	s.mu.Lock()
	s.ensureProgressLocked()

	key := util.NormalizeScenarioKey(scenarioName)
	bids := s.scenarioIndex[key]

	updated := make(map[int]models.BenchmarkProgress)
	for _, bid := range bids {
		progress, ok := s.progressCache[bid]
		if !ok {
			continue
		}
		next, changed := withHigherScores(progress, map[string]float64{key: score})
		if changed {
			s.progressCache[bid] = next
			updated[bid] = next
		}
	}
	if len(updated) > 0 {
		_ = s.saveCacheLocked()
	}
	cb := s.onProgressUpdated
	s.mu.Unlock()

	if cb != nil {
		for bid, p := range updated {
			cb(bid, cloneProgress(p))
		}
	}
}

// GetCachedBenchmarkProgress returns cached progress.
func (s *Service) GetCachedBenchmarkProgress(benchmarkId int) (models.BenchmarkProgress, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()

	s.ensureProgressLocked()
	p, ok := s.progressCache[benchmarkId]
	return cloneProgress(p), ok
}

// Internal helpers

func (s *Service) playerProgressRaw(benchmarkId int, steamID string) (string, error) {
	if steamID == "" {
		return "", errors.New("no Steam ID saved")
	}
	url := fmt.Sprintf(constants.KovaaksPlayerProgressURL, benchmarkId, steamID)

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return "", err
	}
	resp, err := s.httpClient.Do(request)
	if err != nil {
		return "", fmt.Errorf("failed to fetch player progress: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return "", fmt.Errorf("unexpected status %d from progress endpoint", resp.StatusCode)
	}

	b, err := io.ReadAll(io.LimitReader(resp.Body, 32<<20+1))
	if err != nil {
		return "", fmt.Errorf("failed to read progress response: %w", err)
	}
	if len(b) > 32<<20 {
		return "", errors.New("progress response exceeds 32 MiB")
	}
	return string(b), nil
}

func (s *Service) rebuildScenarioIndexLocked() {
	s.scenarioIndex = make(map[string][]int)
	for bid, prog := range s.progressCache {
		for _, cat := range prog.Categories {
			for _, group := range cat.Groups {
				for _, scen := range group.Scenarios {
					key := util.NormalizeScenarioKey(scen.Name)
					if key != "" && !slices.Contains(s.scenarioIndex[key], bid) {
						s.scenarioIndex[key] = append(s.scenarioIndex[key], bid)
					}
				}
			}
		}
	}
}

// saveCacheLocked persists only; score changes do not alter scenario membership.
func (s *Service) saveCacheLocked() error {
	return s.cacheSvc.Save(constants.BenchmarksCacheFileName, s.progressCache)
}

// ensureProgressLocked loads saved progress while there is none in memory. A file
// that cannot be read counts as none.
func (s *Service) ensureProgressLocked() {
	if len(s.progressCache) > 0 {
		return
	}
	var data map[int]models.BenchmarkProgress
	if err := s.cacheSvc.Load(constants.BenchmarksCacheFileName, &data); err == nil && len(data) > 0 {
		s.progressCache = data
		s.rebuildScenarioIndexLocked()
	}
}

// Parsing logic (stateless)

func (s *Service) buildStructuredProgress(raw string, benchmarkId int) (models.BenchmarkProgress, error) {
	var out models.BenchmarkProgress

	scenarios, ranks, overallRank, benchProg, err := parseProgressTokens(raw)
	if err != nil {
		return out, err
	}

	diff := s.difficulty(benchmarkId)

	out.Ranks = mergeRankDefs(ranks, diff)
	out.OverallRank = overallRank
	out.BenchmarkProgress = benchProg
	out.Categories = groupScenariosByMeta(scenarios, diff)

	return out, nil
}

// difficulty returns the catalog's entry for a KovaaK's benchmark id, or nil.
func (s *Service) difficulty(id int) *models.BenchmarkDifficulty {
	list, err := s.GetBenchmarks()
	if err != nil {
		return nil
	}
	for _, b := range list {
		for i := range b.Difficulties {
			if b.Difficulties[i].KovaaksBenchmarkID == id {
				return &b.Difficulties[i]
			}
		}
	}
	return nil
}

type rawRank struct {
	Name  string `json:"name"`
	Color string `json:"color"`
}

func mergeRankDefs(ranks []rawRank, diff *models.BenchmarkDifficulty) []models.RankDef {
	defs := make([]models.RankDef, 0, len(ranks))
	var rankColors map[string]string
	if diff != nil && diff.RankColors != nil {
		rankColors = diff.RankColors
	}
	for _, r := range ranks {
		name := strings.TrimSpace(r.Name)
		if strings.EqualFold(name, "no rank") || name == "" {
			continue
		}
		col := strings.TrimSpace(r.Color)
		for k, v := range rankColors {
			if strings.EqualFold(strings.TrimSpace(k), name) && strings.TrimSpace(v) != "" {
				col = strings.TrimSpace(v)
				break
			}
		}
		if col == "" {
			col = "#60a5fa"
		}
		defs = append(defs, models.RankDef{Name: name, Color: col})
	}
	return defs
}

func groupScenariosByMeta(scenarios []models.ScenarioProgress, diff *models.BenchmarkDifficulty) []models.ProgressCategory {
	cats := []models.ProgressCategory{}
	pos := 0
	if diff == nil || len(diff.Categories) == 0 {
		g := models.ProgressGroup{Scenarios: orEmpty(scenarios)}
		cats = append(cats, models.ProgressCategory{Name: "", Color: "", Groups: []models.ProgressGroup{g}})
		return cats
	}

	for ci, c := range diff.Categories {
		pc := models.ProgressCategory{Name: c.CategoryName, Color: c.Color}
		groups := make([]models.ProgressGroup, 0, len(c.Subcategories))
		for _, sub := range c.Subcategories {
			take := sub.ScenarioCount
			if take < 0 {
				take = 0
			}
			end := pos + min(take, len(scenarios)-pos)
			g := models.ProgressGroup{Name: sub.SubcategoryName, Color: sub.Color, Scenarios: orEmpty(scenarios[pos:end])}
			pos = end
			groups = append(groups, g)
		}
		if ci == len(diff.Categories)-1 && pos < len(scenarios) {
			g := models.ProgressGroup{Scenarios: orEmpty(scenarios[pos:])}
			pos = len(scenarios)
			groups = append(groups, g)
		}
		pc.Groups = groups
		cats = append(cats, pc)
	}
	return cats
}

// ordered decodes a JSON object into its members in written order, which is the
// order the benchmark metadata counts scenarios in.
type ordered[T any] []struct {
	key   string
	value T
}

func (o *ordered[T]) UnmarshalJSON(raw []byte) error {
	dec := json.NewDecoder(bytes.NewReader(raw))
	if open, err := dec.Token(); err != nil || open != json.Delim('{') {
		return errors.New("expected a JSON object")
	}
	for dec.More() {
		key, err := dec.Token()
		if err != nil {
			return err
		}
		var value T
		if err := dec.Decode(&value); err != nil {
			return err
		}
		*o = append(*o, struct {
			key   string
			value T
		}{key.(string), value})
	}
	return nil
}

type rawProgress struct {
	Categories ordered[struct {
		Scenarios ordered[rawScenario] `json:"scenarios"`
	}] `json:"categories"`
	Ranks             []rawRank `json:"ranks"`
	OverallRank       int       `json:"overall_rank"`
	BenchmarkProgress float64   `json:"benchmark_progress"`
}

type rawScenario struct {
	Score        float64   `json:"score"`
	ScenarioRank int       `json:"scenario_rank"`
	RankMaxes    []float64 `json:"rank_maxes"`
}

func parseProgressTokens(raw string) (scenarios []models.ScenarioProgress, ranks []rawRank, overallRank int, benchProg float64, err error) {
	var p rawProgress
	if err := json.Unmarshal([]byte(raw), &p); err != nil {
		return nil, nil, 0, 0, err
	}
	scenarios = []models.ScenarioProgress{}
	for _, category := range p.Categories {
		for _, scenario := range category.value.Scenarios {
			scenarios = append(scenarios, scenarioProgress(scenario.key, scenario.value))
		}
	}
	return scenarios, p.Ranks, p.OverallRank, p.BenchmarkProgress, nil
}

func scenarioProgress(name string, raw rawScenario) models.ScenarioProgress {
	s := models.ScenarioProgress{Name: name, Score: raw.Score / 100, ScenarioRank: raw.ScenarioRank}
	if len(raw.RankMaxes) == 0 {
		return s
	}
	s.Thresholds = append([]float64{initialThresholdBaselineGo(raw.RankMaxes)}, raw.RankMaxes...)
	if top := s.Thresholds[len(s.Thresholds)-1]; top > 0 {
		s.Progress = s.Score / top * 100
	}
	return s
}

func initialThresholdBaselineGo(thresholds []float64) float64 {
	n := len(thresholds)
	if n <= 1 {
		return 0
	}
	sum, count := 0.0, 0
	for i := 1; i < n; i++ {
		difference := thresholds[i] - thresholds[i-1]
		if difference > 0 && !math.IsNaN(difference) && !math.IsInf(difference, 0) {
			sum += difference
			count++
		}
	}
	if count == 0 {
		return 0
	}
	avg := sum / float64(count)
	prev := thresholds[0] - avg
	if prev > 0 {
		return prev
	}
	return 0
}
