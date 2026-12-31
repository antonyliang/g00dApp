package tracking

import (
	"context"
	"fmt"
	"sync"

	"g00dApp/internal/benchmarks"
	"g00dApp/internal/cache"
	"g00dApp/internal/constants"
	"g00dApp/internal/effects"
	"g00dApp/internal/models"
	appsettings "g00dApp/internal/settings"
	"g00dApp/internal/watcher"
)

// Service coordinates stats monitoring, settings, and benchmark updates.
type Service struct {
	mu          sync.Mutex
	watcher     *watcher.Watcher
	settingsSvc *appsettings.Service
	benchmarks  *benchmarks.Service
}

// NewService constructs and wires the subservices.
func NewService(ctx context.Context, fx effects.Effects, settingsSvc *appsettings.Service, benchmarkSvc *benchmarks.Service, cacheSvc *cache.Service) *Service {
	svc := &Service{
		settingsSvc: settingsSvc,
		benchmarks:  benchmarkSvc,
	}

	svc.watcher = watcher.New(ctx, fx, watcherConfig(settingsSvc.Get()), cacheSvc)
	svc.watcher.SetOnScenarioParsed(func(rec models.ScenarioRecord) {
		benchmarkSvc.CheckAndRefreshIfNeeded(rec)
	})

	benchmarkSvc.SetOnProgressUpdated(func(id int, p models.BenchmarkProgress) {
		fx.Emit(fmt.Sprintf("%s%d", constants.EventBenchmarkProgressPrefix, id), p)
	})

	return svc
}

// StartWatcher starts watching the stats folder from the settings and waits for the
// initial scan.
func (s *Service) StartWatcher() {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.watcher.Start()
}

// GetRecent returns recent scenarios.
func (s *Service) GetRecent(limit int) []models.ScenarioRecord {
	return s.watcher.GetRecent(limit)
}

// GetPlayCounts returns scenario name -> total play count from all files.
func (s *Service) GetPlayCounts() map[string]int {
	return s.watcher.GetPlayCounts()
}

// GetRatingRuns returns scored runs without the startup history limit.
func (s *Service) GetRatingRuns() ([]models.RatingRun, error) {
	return s.watcher.GetRatingRuns()
}

// GetTrainingStats summarizes every run in the stats folder.
func (s *Service) GetTrainingStats() (models.TrainingStats, error) {
	return s.watcher.GetTrainingStats()
}

// GetLastScores returns the last N scores for a specific scenario from local files.
func (s *Service) GetLastScores(scenarioName string, limit int) []models.ScenarioScore {
	return s.watcher.GetLastScores(scenarioName, limit)
}

// GetScenarioHistory returns the full (unbounded) play history for a scenario
// from local stats files.
func (s *Service) GetScenarioHistory(scenarioName string) []models.ScenarioRecord {
	return s.watcher.GetScenarioHistory(scenarioName)
}

// UpdateSettings applies the given settings object, persists it, and updates
// the stats watcher to reflect the change.
func (s *Service) UpdateSettings(newS models.Settings) error {
	return s.commitSettings(func() error { return s.settingsSvc.UpdateConfig(newS) })
}

// ResetSettings selects against the latest persisted state, so unrelated note
// or favorite changes cannot be lost between a reset snapshot and its commit.
func (s *Service) ResetSettings(defaults models.Settings, selection appsettings.ResetSelection) error {
	return s.commitSettings(func() error { return s.settingsSvc.ResetSelected(defaults, selection) })
}

// commitSettings serializes configuration commits and their external effects.
func (s *Service) commitSettings(commit func() error) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	prev := s.settingsSvc.Get()

	// Persist new settings
	if err := commit(); err != nil {
		return err
	}

	// Re-fetch sanitized settings after the atomic commit.
	next := s.settingsSvc.Get()
	var err error
	if next.SteamIDOverride != prev.SteamIDOverride {
		if err = s.benchmarks.ForgetProgress(); err != nil {
			err = fmt.Errorf("settings saved, but the previous account's progress is still on disk; use Clear Cache: %w", err)
		}
	}
	// Only the folder and the startup limit reach the watcher.
	if cfg := watcherConfig(next); cfg != watcherConfig(prev) {
		s.watcher.Reconfigure(cfg)
	}
	return err
}

// watcherConfig leaves the timings at the watcher's defaults.
func watcherConfig(current models.Settings) models.WatcherConfig {
	return models.WatcherConfig{Path: current.StatsDir, ParseExistingLimit: current.MaxExistingOnStart}
}
