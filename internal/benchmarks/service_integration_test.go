package benchmarks

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"reflect"
	"strings"
	"sync"
	"sync/atomic"
	"testing"

	"g00dApp/internal/cache"
	"g00dApp/internal/constants"
	"g00dApp/internal/models"
	"g00dApp/internal/settings"
)

type transportFunc func(*http.Request) (*http.Response, error)

func (f transportFunc) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }
func progressResponse(score int) string {
	return fmt.Sprintf(`{"categories":{"Tracking":{"scenarios":{"Alpha":{"score":%d,"rank_maxes":[100,200,300]}}}}}`, score*100)
}
func progressService(t *testing.T, transport http.RoundTripper) *Service {
	t.Helper()
	t.Setenv("HOME", t.TempDir())
	settingsService := settings.NewService()
	configuration := settingsService.Get()
	configuration.SteamIDOverride = "76561198000000000"
	if err := settingsService.UpdateConfig(configuration); err != nil {
		t.Fatal(err)
	}
	service := NewService(settingsService, cache.NewService())
	service.catalogPath = ""
	service.embedded = catalogJSON(benchJSON("A", 1, "#fff"), benchJSON("B", 2, "#fff"), benchJSON("C", 3, "#fff"), benchJSON("D", 4, "#fff"))
	service.httpClient = &http.Client{Transport: transport}
	return service
}
func saveSteamID(t *testing.T, service *Service, id string) {
	t.Helper()
	configuration := service.settingsSvc.Get()
	configuration.SteamIDOverride = id
	if err := service.settingsSvc.UpdateConfig(configuration); err != nil {
		t.Fatal(err)
	}
}
func successResponse(raw string) *http.Response {
	return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(raw)), Header: make(http.Header)}
}
func TestServiceSnapshotsLocalBestCallbacksAndPersistence(t *testing.T) {
	service := progressService(t, transportFunc(func(*http.Request) (*http.Response, error) { return successResponse(progressResponse(100)), nil }))
	var callbacks []models.BenchmarkProgress
	service.SetOnProgressUpdated(func(_ int, p models.BenchmarkProgress) {
		callbacks = append(callbacks, cloneProgress(p))
		p.Categories[0].Groups[0].Scenarios[0].Score = -99
	})
	fetched, err := service.RefreshBenchmarkProgress(1)
	if err != nil {
		t.Fatal(err)
	}
	before, _ := json.Marshal(fetched)
	snapshot, _ := service.GetCachedBenchmarkProgress(1)
	snapshot.Categories[0].Groups[0].Scenarios[0].Thresholds[0] = -9
	service.CheckAndRefreshIfNeeded(models.ScenarioRecord{Stats: map[string]interface{}{"Scenario": "ALPHA", "Score": 250}})
	after, _ := json.Marshal(fetched)
	if string(before) != string(after) {
		t.Fatal("previous snapshot changed after local best")
	}
	got, _ := service.GetCachedBenchmarkProgress(1)
	scenario, _ := findScenario(got, "Alpha")
	if scenario.Score != 250 || scenario.Thresholds[0] != 0 || scenario.ScenarioRank != 2 || len(callbacks) != 2 {
		t.Fatalf("best/callbacks=%+v,%d", scenario, len(callbacks))
	}
	oldCallback, _ := findScenario(callbacks[0], "Alpha")
	if oldCallback.Score != 100 {
		t.Fatal("previous callback mutated")
	}
	service.CheckAndRefreshIfNeeded(models.ScenarioRecord{Stats: map[string]interface{}{"Scenario": "Alpha", "Score": 200}})
	if len(callbacks) != 2 {
		t.Fatal("lower score emitted update")
	}
	reconciled, err := service.RefreshBenchmarkProgress(1)
	if err != nil {
		t.Fatal(err)
	}
	scenario, _ = findScenario(reconciled, "Alpha")
	if scenario.Score != 250 {
		t.Fatal("lagging remote erased local best")
	}
	var persisted map[int]models.BenchmarkProgress
	if err := service.cacheSvc.Load(constants.BenchmarksCacheFileName, &persisted); err != nil {
		t.Fatal(err)
	}
	scenario, _ = findScenario(persisted[1], "Alpha")
	if scenario.Score != 250 {
		t.Fatal("local best not persisted")
	}
}
func TestBulkPartialFailureConcurrencyAndRetry(t *testing.T) {
	var active, peak atomic.Int32
	var mu sync.Mutex
	requests := make(map[string]int)
	release := make(chan struct{})
	started := make(chan struct{}, 4)
	var fail atomic.Bool
	fail.Store(true)
	transport := transportFunc(func(request *http.Request) (*http.Response, error) {
		n := active.Add(1)
		defer active.Add(-1)
		for previous := peak.Load(); n > previous; previous = peak.Load() {
			if peak.CompareAndSwap(previous, n) {
				break
			}
		}
		mu.Lock()
		requests[request.URL.Query().Get("benchmarkId")]++
		mu.Unlock()
		started <- struct{}{}
		<-release
		if fail.Load() && request.URL.Query().Get("benchmarkId") == "2" {
			return nil, errors.New("offline fixture")
		}
		return successResponse(progressResponse(100)), nil
	})
	service := progressService(t, transport)
	done := make(chan struct{})
	var results map[int]models.BenchmarkProgress
	var fetchErr error
	go func() { results, fetchErr = service.GetAllBenchmarkProgresses(); close(done) }()
	for i := 0; i < 3; i++ {
		<-started
	}
	close(release)
	<-done
	var partial *BulkProgressError
	if !errors.As(fetchErr, &partial) || len(results) != 3 || len(partial.Failures) != 1 || peak.Load() > 3 {
		t.Fatalf("partial result=%d, error=%v, peak=%d", len(results), fetchErr, peak.Load())
	}
	// Drain the fourth start before retry; only the one missing ID should be fetched.
	<-started
	fail.Store(false)
	results, fetchErr = service.GetAllBenchmarkProgresses()
	if fetchErr != nil || len(results) != 4 {
		t.Fatalf("retry=%d,%v", len(results), fetchErr)
	}
	mu.Lock()
	defer mu.Unlock()
	for path, count := range requests {
		want := 1
		if path == "2" {
			want = 2
		}
		if count != want {
			t.Fatalf("requests[%s]=%d want %d", path, count, want)
		}
	}
}
func TestBulkKeepsLocalBestSetWhileFetchingAndIsolatesResults(t *testing.T) {
	release := make(chan struct{})
	started := make(chan struct{}, 4)
	service := progressService(t, transportFunc(func(*http.Request) (*http.Response, error) {
		started <- struct{}{}
		<-release
		return successResponse(progressResponse(100)), nil
	}))
	service.progressCache[1] = makeProgress(models.ScenarioProgress{Name: "Alpha", Score: 100, Thresholds: []float64{0, 100, 200, 300}})
	service.rebuildScenarioIndexLocked()
	snapshot, _ := service.GetCachedBenchmarkProgress(1)
	done := make(chan struct{})
	var result map[int]models.BenchmarkProgress
	var fetchErr error
	go func() { result, fetchErr = service.GetAllBenchmarkProgresses(); close(done) }()
	<-started
	service.CheckAndRefreshIfNeeded(models.ScenarioRecord{Stats: map[string]interface{}{"Scenario": "Alpha", "Score": 250}})
	close(release)
	<-done
	if fetchErr != nil {
		t.Fatal(fetchErr)
	}
	scenario, _ := findScenario(result[1], "Alpha")
	if scenario.Score != 250 {
		t.Fatal("bulk fetch lost the concurrent best")
	}
	prior, _ := findScenario(snapshot, "Alpha")
	if prior.Score != 100 {
		t.Fatal("old snapshot changed")
	}
	result[1].Categories[0].Groups[0].Scenarios[0].Score = -1
	got, _ := service.GetCachedBenchmarkProgress(1)
	scenario, _ = findScenario(got, "Alpha")
	if scenario.Score != 250 {
		t.Fatal("result aliases service cache")
	}
	// Concurrent serialization must not race immutable score updates.
	var workers sync.WaitGroup
	workers.Add(1)
	go func() {
		defer workers.Done()
		for i := 0; i < 100; i++ {
			_, _ = json.Marshal(got)
		}
	}()
	for score := 251; score < 351; score++ {
		service.CheckAndRefreshIfNeeded(models.ScenarioRecord{Stats: map[string]interface{}{"Scenario": "Alpha", "Score": score}})
	}
	workers.Wait()
}
func TestBulkAllFailAndMissingIdentity(t *testing.T) {
	service := progressService(t, transportFunc(func(*http.Request) (*http.Response, error) { return nil, errors.New("offline") }))
	result, err := service.GetAllBenchmarkProgresses()
	var partial *BulkProgressError
	if !errors.As(err, &partial) || len(result) != 0 || len(partial.Failures) != 4 || !strings.Contains(partial.Error(), "1:") {
		t.Fatalf("all fail=%v,%v", result, err)
	}
	saveSteamID(t, service, "")
	if _, err := service.RefreshBenchmarkProgress(1); err == nil || strings.Contains(err.Error(), "offline") {
		t.Fatalf("missing identity: %v, want an error before any request", err)
	}
	ids := benchmarkIDs([]models.Benchmark{{Difficulties: []models.BenchmarkDifficulty{{KovaaksBenchmarkID: 2}, {KovaaksBenchmarkID: 1}, {KovaaksBenchmarkID: 2}}}})
	if !reflect.DeepEqual(ids, []int{1, 2}) {
		t.Fatalf("IDs=%v", ids)
	}
}

func TestStructuredProgressMetadataAndCacheReload(t *testing.T) {
	service := progressService(t, transportFunc(func(*http.Request) (*http.Response, error) { return successResponse(progressResponse(150)), nil }))
	service.embedded = []byte(`[{"benchmarkName":"energy","rankCalculation":"ra-s5","difficulties":[{"difficultyName":"Advanced","kovaaksBenchmarkId":1,"rankColors":{"Bronze":"#123456"},"categories":[{"categoryName":"Tracking","subcategories":[{"subcategoryName":"smooth","scenarioCount":1}]}]}]}]`)
	got, err := service.RefreshBenchmarkProgress(1)
	if err != nil {
		t.Fatal(err)
	}
	scenario, _ := findScenario(got, "Alpha")
	if got.Categories[0].Name != "Tracking" || scenario.Score != 150 {
		t.Fatalf("metadata=%+v", got)
	}
	service.CheckAndRefreshIfNeeded(models.ScenarioRecord{Stats: map[string]interface{}{"Scenario": "Alpha", "Score": 200}})
	got, _ = service.GetCachedBenchmarkProgress(1)
	scenario, _ = findScenario(got, "Alpha")
	if scenario.Score != 200 {
		t.Fatalf("updated score=%v", scenario.Score)
	}
	service.mu.Lock()
	service.progressCache = make(map[int]models.BenchmarkProgress)
	service.scenarioIndex = nil
	service.mu.Unlock()
	got, cached := service.GetCachedBenchmarkProgress(1)
	if !cached {
		t.Fatal("not reloaded")
	}
	scenario, _ = findScenario(got, "Alpha")
	if scenario.Score != 200 || len(service.scenarioIndex["alpha"]) != 1 {
		t.Fatal("cache reload did not restore best/index")
	}
}

func TestProgressMembershipTracksFreshResponsesAndAcceptsNullCache(t *testing.T) {
	var raw atomic.Value
	raw.Store(progressResponse(100))
	service := progressService(t, transportFunc(func(*http.Request) (*http.Response, error) {
		return successResponse(raw.Load().(string)), nil
	}))
	if err := service.cacheSvc.Save(constants.BenchmarksCacheFileName, nil); err != nil {
		t.Fatal(err)
	}
	if _, err := service.RefreshBenchmarkProgress(1); err != nil {
		t.Fatal(err)
	}
	service.CheckAndRefreshIfNeeded(models.ScenarioRecord{Stats: map[string]interface{}{"Scenario": "Alpha", "Score": 150}})
	if !reflect.DeepEqual(service.scenarioIndex["alpha"], []int{1}) {
		t.Fatalf("local-best membership changed: %+v", service.scenarioIndex)
	}
	raw.Store(`{"categories":{"Tracking":{"scenarios":{"Beta":{"score":10000,"rank_maxes":[100,200,300]}}}}}`)
	if _, err := service.RefreshBenchmarkProgress(1); err != nil {
		t.Fatal(err)
	}
	if len(service.scenarioIndex["alpha"]) != 0 || !reflect.DeepEqual(service.scenarioIndex["beta"], []int{1}) {
		t.Fatalf("fresh response did not replace membership: %+v", service.scenarioIndex)
	}
	if _, err := service.GetAllBenchmarkProgresses(); err != nil {
		t.Fatal(err)
	}
	if len(service.scenarioIndex["beta"]) != 4 {
		t.Fatalf("bulk response did not index all successes: %+v", service.scenarioIndex)
	}
}

func TestLocalBestUnderDecoratedNameRaisesCachedScore(t *testing.T) {
	service := progressService(t, transportFunc(func(*http.Request) (*http.Response, error) { return successResponse(progressResponse(100)), nil }))
	if _, err := service.RefreshBenchmarkProgress(1); err != nil {
		t.Fatal(err)
	}
	service.CheckAndRefreshIfNeeded(models.ScenarioRecord{Stats: map[string]any{"Scenario": "✦ ALPHA ", "Score": 250}})
	got, _ := service.GetCachedBenchmarkProgress(1)
	if scenario, _ := findScenario(got, "Alpha"); scenario.Score != 250 {
		t.Fatalf("cached score = %v, want the local best", scenario.Score)
	}
	service.CheckAndRefreshIfNeeded(models.ScenarioRecord{Stats: map[string]any{"Scenario": "✦", "Score": 900}})
	got, _ = service.GetCachedBenchmarkProgress(1)
	if scenario, _ := findScenario(got, "Alpha"); scenario.Score != 250 {
		t.Fatalf("a name without a key raised the score to %v", scenario.Score)
	}
}
