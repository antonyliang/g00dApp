package benchmarks

import (
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"testing"

	"g00dApp/internal/cache"
	"g00dApp/internal/constants"
	"g00dApp/internal/models"
)

const oldID, newID = "76561198000000000", "76561198000000001"

// accountTransport answers with 300 for oldID and 100 for any other account.
func accountTransport(request *http.Request) (*http.Response, error) {
	if request.URL.Query().Get("steamId") == oldID {
		return successResponse(progressResponse(300)), nil
	}
	return successResponse(progressResponse(100)), nil
}

func alphaScore(t *testing.T, progress models.BenchmarkProgress) float64 {
	t.Helper()
	scenario, ok := findScenario(progress, "Alpha")
	if !ok {
		t.Fatalf("no Alpha in %+v", progress)
	}
	return scenario.Score
}

func TestForgetProgressClearsMemoryAndDisk(t *testing.T) {
	service := progressService(t, transportFunc(accountTransport))
	if _, err := service.RefreshBenchmarkProgress(1); err != nil {
		t.Fatal(err)
	}
	saveSteamID(t, service, newID)
	if err := service.ForgetProgress(); err != nil {
		t.Fatal(err)
	}
	if _, ok := service.GetCachedBenchmarkProgress(1); ok {
		t.Fatal("old account's progress survived")
	}
	if _, ok := NewService(service.settingsSvc, cache.NewService()).GetCachedBenchmarkProgress(1); ok {
		t.Fatal("old account's progress survived on disk")
	}
	got, err := service.RefreshBenchmarkProgress(1)
	if err != nil || alphaScore(t, got) != 100 {
		t.Fatalf("new account's progress = %+v, %v", got, err)
	}
	if err := service.ForgetProgress(); err != nil {
		t.Fatal(err)
	}
	if err := service.ForgetProgress(); err != nil {
		t.Fatalf("nothing to forget: %v", err)
	}
}

// changeDuringFetch switches accounts while requests for the old one are waiting.
func changeDuringFetch(t *testing.T, fetch func(*Service) error) (*Service, error) {
	t.Helper()
	started, release := make(chan struct{}, 4), make(chan struct{})
	service := progressService(t, transportFunc(func(request *http.Request) (*http.Response, error) {
		started <- struct{}{}
		<-release
		return accountTransport(request)
	}))
	done := make(chan error)
	go func() { done <- fetch(service) }()
	<-started
	saveSteamID(t, service, newID)
	if err := service.ForgetProgress(); err != nil {
		t.Fatal(err)
	}
	close(release)
	return service, <-done
}

func TestFetchForThePreviousAccountIsDiscarded(t *testing.T) {
	service, err := changeDuringFetch(t, func(s *Service) error {
		s.SetOnProgressUpdated(func(int, models.BenchmarkProgress) { t.Error("published the old account's progress") })
		_, err := s.RefreshBenchmarkProgress(1)
		return err
	})
	if !errors.Is(err, errSteamIDChanged) {
		t.Fatalf("error = %v", err)
	}
	if _, ok := service.GetCachedBenchmarkProgress(1); ok {
		t.Fatal("old account's progress stored for the new one")
	}
}

func TestBulkFetchAcrossAnAccountChangeHoldsNoOldScores(t *testing.T) {
	var results map[int]models.BenchmarkProgress
	service, err := changeDuringFetch(t, func(s *Service) (err error) {
		s.progressCache[4] = makeProgress(models.ScenarioProgress{Name: "Alpha", Score: 300})
		results, err = s.GetAllBenchmarkProgresses()
		return err
	})
	var partial *BulkProgressError
	if !errors.As(err, &partial) || len(partial.Failures) == 0 {
		t.Fatalf("error = %v, want the discarded fetches reported", err)
	}
	if _, ok := results[4]; ok {
		t.Fatal("returned progress cached for the old account")
	}
	for id, progress := range results {
		if alphaScore(t, progress) != 100 {
			t.Fatalf("benchmark %d holds the old account's score", id)
		}
	}
	var saved map[int]models.BenchmarkProgress
	_ = service.cacheSvc.Load(constants.BenchmarksCacheFileName, &saved) // missing when every fetch was for the old account
	for id, progress := range saved {
		if alphaScore(t, progress) != 100 {
			t.Fatalf("benchmark %d saved with the old account's score", id)
		}
	}
}

func TestProgressListsAreNeverNull(t *testing.T) {
	difficulty := &models.BenchmarkDifficulty{Categories: []models.BenchmarkCategory{{Subcategories: []models.BenchmarkSubcategory{{ScenarioCount: 1}, {ScenarioCount: 2}}}}}
	for name, groups := range map[string][]models.ProgressCategory{
		"metadata beyond the scenarios": groupScenariosByMeta([]models.ScenarioProgress{{Name: "Alpha", Thresholds: []float64{}}}, difficulty),
		"no metadata":                   groupScenariosByMeta(nil, nil),
	} {
		if encoded, _ := json.Marshal(groups); strings.Contains(string(encoded), "null") {
			t.Errorf("%s: %s", name, encoded)
		}
	}
}

func TestCachedNullListsReachTheFrontendAsEmpty(t *testing.T) {
	service := progressService(t, transportFunc(accountTransport))
	saved := json.RawMessage(`{"1":{"ranks":[],"categories":[{"name":"Tracking","groups":[{"scenarios":null},{"scenarios":[{"name":"Alpha","thresholds":null}]}]}]}}`)
	if err := service.cacheSvc.Save(constants.BenchmarksCacheFileName, saved); err != nil {
		t.Fatal(err)
	}
	one, ok := service.GetCachedBenchmarkProgress(1)
	if !ok {
		t.Fatal("cache not loaded")
	}
	all, err := service.GetAllBenchmarkProgresses()
	if err != nil {
		t.Fatal(err)
	}
	for name, progress := range map[string]models.BenchmarkProgress{"single": one, "bulk": all[1]} {
		if encoded, _ := json.Marshal(progress); strings.Contains(string(encoded), "null") {
			t.Errorf("%s: %s", name, encoded)
		}
	}
}
