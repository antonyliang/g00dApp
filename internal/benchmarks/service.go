package benchmarks

import (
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
	"g00dApp/internal/steam"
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
		s.progressCache = make(map[int]models.BenchmarkProgress)
		s.scenarioIndex = make(map[string][]int)
	})
	return s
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

// GetBenchmarkProgress returns progress for a specific benchmark.
func (s *Service) GetBenchmarkProgress(benchmarkId int, useCache bool) (models.BenchmarkProgress, bool, error) {
	if useCache {
		if p, ok := s.GetCachedBenchmarkProgress(benchmarkId); ok {
			return p, true, nil
		}
	}

	raw, err := s.GetPlayerProgressRaw(benchmarkId)
	if err != nil {
		return models.BenchmarkProgress{}, false, err
	}
	prog, err := s.buildStructuredProgress(raw, benchmarkId)
	if err != nil {
		return models.BenchmarkProgress{}, false, err
	}

	// Merge in any locally-achieved higher scores before caching/returning, so a
	// remote fetch that lags behind local play can never lower a score below the
	// best the player has actually achieved (see CheckAndRefreshIfNeeded).
	s.mu.Lock()
	if len(s.progressCache) == 0 {
		// ignore error; start fresh if load fails
		_, _ = s.loadCacheLocked()
	}
	if existing, ok := s.progressCache[benchmarkId]; ok {
		prog, _ = withHigherScores(prog, scenarioScores(existing))
	}
	s.progressCache[benchmarkId] = prog
	s.rebuildScenarioIndexLocked()
	_ = s.saveCacheLocked()
	cb := s.onProgressUpdated
	s.mu.Unlock()

	if cb != nil {
		cb(benchmarkId, cloneProgress(prog))
	}

	return cloneProgress(prog), false, nil
}

// GetAllBenchmarkProgresses fills missing progress while retaining cached results.
func (s *Service) GetAllBenchmarkProgresses() (map[int]models.BenchmarkProgress, error) {
	return s.allProgresses(false)
}

// RefreshAllBenchmarkProgresses refreshes all progress and returns partial results on failure.
func (s *Service) RefreshAllBenchmarkProgresses() (map[int]models.BenchmarkProgress, error) {
	return s.allProgresses(true)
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
// (see mergePreserveHigherScores).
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
	if len(s.progressCache) == 0 {
		_, _ = s.loadCacheLocked()
	}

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

	if len(s.progressCache) == 0 {
		_, _ = s.loadCacheLocked()
	}
	p, ok := s.progressCache[benchmarkId]
	return cloneProgress(p), ok
}

// Internal helpers

func (s *Service) GetPlayerProgressRaw(benchmarkId int) (string, error) {
	steamID := steam.GetSteamID(s.settingsSvc.Get())
	if steamID == "" {
		return "", errors.New("steam ID not found")
	}
	url := fmt.Sprintf(constants.KovaaksPlayerProgressURL, benchmarkId, steamID)

	client := s.httpClient
	if client == nil {
		client = http.DefaultClient
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return "", err
	}
	resp, err := client.Do(request)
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

func (s *Service) loadCacheLocked() (map[int]models.BenchmarkProgress, error) {
	if !s.cacheSvc.Exists(constants.BenchmarksCacheFileName) {
		return make(map[int]models.BenchmarkProgress), nil
	}
	var data map[int]models.BenchmarkProgress
	if err := s.cacheSvc.Load(constants.BenchmarksCacheFileName, &data); err != nil {
		return nil, err
	}
	if data == nil {
		data = make(map[int]models.BenchmarkProgress)
	}
	s.progressCache = data
	s.rebuildScenarioIndexLocked()
	return data, nil
}

// Parsing logic (stateless)

func (s *Service) buildStructuredProgress(raw string, benchmarkId int) (models.BenchmarkProgress, error) {
	var out models.BenchmarkProgress

	scenarios, ranks, overallRank, benchProg, err := parseProgressTokens(raw)
	if err != nil {
		return out, err
	}

	_, diff := s.findDifficultyByBenchmarkID(benchmarkId)

	out.Ranks = mergeRankDefs(ranks, diff)
	out.OverallRank = overallRank
	out.BenchmarkProgress = benchProg
	out.Categories = groupScenariosByMeta(scenarios, diff)

	return out, nil
}

func (s *Service) findDifficultyByBenchmarkID(benchmarkId int) (*models.Benchmark, *models.BenchmarkDifficulty) {
	list, err := s.GetBenchmarks()
	if err != nil {
		return nil, nil
	}
	for i := range list {
		b := &list[i]
		for j := range b.Difficulties {
			d := &b.Difficulties[j]
			if d.KovaaksBenchmarkID == benchmarkId {
				return b, d
			}
		}
	}
	return nil, nil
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
		g := models.ProgressGroup{Scenarios: make([]models.ScenarioProgress, 0, len(scenarios))}
		g.Scenarios = append(g.Scenarios, scenarios...)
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
			g := models.ProgressGroup{Name: sub.SubcategoryName, Color: sub.Color}
			if end > pos {
				g.Scenarios = append(g.Scenarios, scenarios[pos:end]...)
			}
			pos = end
			groups = append(groups, g)
		}
		if ci == len(diff.Categories)-1 && pos < len(scenarios) {
			g := models.ProgressGroup{}
			g.Scenarios = append(g.Scenarios, scenarios[pos:]...)
			pos = len(scenarios)
			groups = append(groups, g)
		}
		pc.Groups = groups
		cats = append(cats, pc)
	}
	return cats
}

func parseProgressTokens(raw string) (scenarios []models.ScenarioProgress, ranks []rawRank, overallRank int, benchProg float64, err error) {
	dec := json.NewDecoder(strings.NewReader(raw))
	dec.UseNumber()
	scenarios = []models.ScenarioProgress{}
	var tok json.Token
	if tok, err = dec.Token(); err != nil {
		return
	}
	if d, ok := tok.(json.Delim); !ok || d != '{' {
		err = fmt.Errorf("progress: expected object start")
		return
	}
	for dec.More() {
		kt, e := dec.Token()
		if e != nil {
			err = e
			return
		}
		key, _ := kt.(string)
		switch key {
		case "categories":
			var parsed []models.ScenarioProgress
			parsed, err = parseCategories(dec)
			if err != nil {
				return
			}
			scenarios = append(scenarios, parsed...)
		case "ranks":
			var rr []rawRank
			if e := dec.Decode(&rr); e != nil {
				err = e
				return
			}
			for _, r := range rr {
				if strings.EqualFold(strings.TrimSpace(r.Name), "no rank") {
					continue
				}
				ranks = append(ranks, r)
			}
		case "overall_rank":
			var n json.Number
			if e := dec.Decode(&n); e != nil {
				err = e
				return
			}
			v, parseErr := n.Int64()
			if parseErr != nil {
				err = fmt.Errorf("overall_rank: %w", parseErr)
				return
			}
			overallRank = int(v)
		case "benchmark_progress":
			var n json.Number
			if e := dec.Decode(&n); e != nil {
				err = e
				return
			}
			benchProg, err = n.Float64()
			if err != nil {
				return
			}
		default:
			var discard any
			if e := dec.Decode(&discard); e != nil {
				err = e
				return
			}
		}
	}
	if _, e := dec.Token(); e != nil {
		err = e
		return
	}
	if _, e := dec.Token(); e != io.EOF {
		if e == nil {
			err = errors.New("progress: trailing data")
		} else {
			err = e
		}
	}
	return
}

func parseCategories(dec *json.Decoder) (scenarios []models.ScenarioProgress, err error) {
	t, err := dec.Token()
	if err != nil {
		return nil, err
	}
	d, ok := t.(json.Delim)
	if !ok || d != '{' {
		return nil, fmt.Errorf("categories: expected '{'")
	}
	for dec.More() {
		if _, err := dec.Token(); err != nil {
			return nil, err
		}
		t2, err := dec.Token()
		if err != nil {
			return nil, err
		}
		d2, ok := t2.(json.Delim)
		if !ok || d2 != '{' {
			return nil, fmt.Errorf("categories: expected category object")
		}
		for dec.More() {
			fkeyTok, err := dec.Token()
			if err != nil {
				return nil, err
			}
			fkey, _ := fkeyTok.(string)
			if fkey == "scenarios" {
				parsed, parseErr := parseScenarios(dec)
				if parseErr != nil {
					return nil, parseErr
				}
				scenarios = append(scenarios, parsed...)
				continue
			}
			var discard any
			if err := dec.Decode(&discard); err != nil {
				return nil, err
			}
		}
		if _, err := dec.Token(); err != nil {
			return nil, err
		}
	}
	_, err = dec.Token()
	return scenarios, err
}

func parseScenarios(dec *json.Decoder) (scenarios []models.ScenarioProgress, err error) {
	t, err := dec.Token()
	if err != nil {
		return nil, err
	}
	d, ok := t.(json.Delim)
	if !ok || d != '{' {
		return nil, fmt.Errorf("scenarios: expected '{'")
	}
	for dec.More() {
		nt, err := dec.Token()
		if err != nil {
			return nil, err
		}
		name, _ := nt.(string)
		t2, err := dec.Token()
		if err != nil {
			return nil, err
		}
		d2, ok := t2.(json.Delim)
		if !ok || d2 != '{' {
			return nil, fmt.Errorf("scenario: expected object")
		}
		s := models.ScenarioProgress{Name: name}
		for dec.More() {
			fkTok, err := dec.Token()
			if err != nil {
				return nil, err
			}
			fk, _ := fkTok.(string)
			switch fk {
			case "score":
				var n json.Number
				if err := dec.Decode(&n); err != nil {
					return nil, err
				}
				f, parseErr := n.Float64()
				if parseErr != nil {
					return nil, parseErr
				}
				s.Score = f / 100.0
			case "scenario_rank":
				var n json.Number
				if err := dec.Decode(&n); err != nil {
					return nil, err
				}
				v, parseErr := n.Int64()
				if parseErr != nil {
					return nil, parseErr
				}
				s.ScenarioRank = int(v)
			case "rank_maxes":
				var arr []json.Number
				if err := dec.Decode(&arr); err != nil {
					return nil, err
				}
				for _, n := range arr {
					f, parseErr := n.Float64()
					if parseErr != nil {
						return nil, parseErr
					}
					s.Thresholds = append(s.Thresholds, f)
				}
			default:
				var discard any
				if err := dec.Decode(&discard); err != nil {
					return nil, err
				}
			}
		}
		if _, err := dec.Token(); err != nil {
			return nil, err
		}
		if len(s.Thresholds) > 0 {
			base := initialThresholdBaselineGo(s.Thresholds)
			s.Thresholds = append([]float64{base}, s.Thresholds...)
			maxThreshold := s.Thresholds[len(s.Thresholds)-1]
			if maxThreshold > 0 {
				s.Progress = (s.Score / maxThreshold) * 100.0
			}
		}
		scenarios = append(scenarios, s)
	}
	_, err = dec.Token()
	return scenarios, err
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
