package tracking

import (
	"context"
	"fmt"
	"sync"
	"time"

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
	fx          effects.Effects
	watcher     *watcher.Watcher
	settingsSvc *appsettings.Service
}

// NewService constructs and wires the subservices.
func NewService(ctx context.Context, fx effects.Effects, settingsSvc *appsettings.Service, benchmarkSvc *benchmarks.Service, cacheSvc *cache.Service) *Service {
	svc := &Service{
		fx:          fx,
		settingsSvc: settingsSvc,
	}

	settings := settingsSvc.Get()

	// Initialize Watcher with default/current settings
	defaultCfg := watcherConfig(settings, settings.StatsDir)

	svc.watcher = watcher.New(ctx, fx, defaultCfg, cacheSvc)
	svc.watcher.SetOnScenarioParsed(func(rec models.ScenarioRecord) {
		benchmarkSvc.CheckAndRefreshIfNeeded(rec)
	})

	benchmarkSvc.SetOnProgressUpdated(func(id int, p models.BenchmarkProgress) {
		fx.Emit(fmt.Sprintf("%s%d", constants.EventBenchmarkProgressPrefix, id), p)
		fx.Emit(constants.EventBenchmarkProgressUpdated, map[string]interface{}{
			"id":       id,
			"progress": p,
		})
	})

	return svc
}

// StartWatcher starts the watcher using the stored settings.
func (s *Service) StartWatcher(path string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	current := s.settingsSvc.Get()
	if path != "" {
		if err := s.settingsSvc.SetStatsDir(path); err != nil {
			return err
		}
		current = s.settingsSvc.Get()
	}

	// Configure watcher
	finalPath := current.StatsDir
	if finalPath == "" {
		finalPath = appsettings.DefaultStatsDir()
	}

	cfg := watcherConfig(current, finalPath)

	if err := s.watcher.Stop(); err != nil {
		return err
	}
	if err := s.watcher.UpdateConfig(cfg); err != nil {
		return err
	}
	s.watcher.Clear()

	if err := s.watcher.Start(); err != nil {
		s.fx.Errorf("Watcher start error: %v", err)
		return err
	}
	return nil
}

// StopWatcher stops the watcher.
func (s *Service) StopWatcher() error {
	// The watcher pointer is fixed at construction. Delegate lifecycle locking
	// directly so Stop can cancel a Start waiting for its initial scan while
	// the configuration transaction still holds s.mu.
	if s.watcher == nil {
		return nil
	}
	return s.watcher.Stop()
}

// GetRecent returns recent scenarios.
func (s *Service) GetRecent(limit int) []models.ScenarioRecord {
	if s.watcher == nil {
		return nil
	}
	return s.watcher.GetRecent(limit)
}

// GetPlayCounts returns scenario name -> total play count from all files.
func (s *Service) GetPlayCounts() map[string]int {
	if s.watcher == nil {
		return nil
	}
	return s.watcher.GetPlayCounts()
}

// GetRatingRuns returns scored runs without the startup history limit.
func (s *Service) GetRatingRuns() ([]models.RatingRun, error) {
	if s.watcher == nil {
		return nil, nil
	}
	return s.watcher.GetRatingRuns()
}

// GetTrainingStats summarizes every run in the stats folder.
func (s *Service) GetTrainingStats() (models.TrainingStats, error) {
	if s.watcher == nil {
		return models.TrainingStats{}, nil
	}
	return s.watcher.GetTrainingStats()
}

// GetLastScores returns the last N scores for a specific scenario from local files.
func (s *Service) GetLastScores(scenarioName string, limit int) []models.ScenarioScore {
	if s.watcher == nil {
		return nil
	}
	return s.watcher.GetLastScores(scenarioName, limit)
}

// GetScenarioHistory returns the full (unbounded) play history for a scenario
// from local stats files.
func (s *Service) GetScenarioHistory(scenarioName string) []models.ScenarioRecord {
	if s.watcher == nil {
		return nil
	}
	return s.watcher.GetScenarioHistory(scenarioName)
}

// IsWatcherRunning indicates if the watcher loop is active.
func (s *Service) IsWatcherRunning() bool {
	if s.watcher == nil {
		return false
	}
	return s.watcher.IsRunning()
}

// UpdateSettings applies the given settings object, persists it, and updates
// the stats watcher to reflect the change.
func (s *Service) UpdateSettings(newS models.Settings) error {
	return s.commitSettings(func() error { return s.settingsSvc.UpdateConfig(newS) })
}

// OverwriteSettings applies the given settings object exactly as provided.
func (s *Service) OverwriteSettings(newS models.Settings) error {
	return s.commitSettings(func() error { return s.settingsSvc.Update(newS) })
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
	prevSettings := s.settingsSvc.Get()

	// Persist new settings
	if err := commit(); err != nil {
		return err
	}

	// Re-fetch sanitized settings after the atomic commit.
	newS := s.settingsSvc.Get()

	// Determine if we need to restart the watcher
	needsWatcherRestart := prevSettings.StatsDir != newS.StatsDir ||
		prevSettings.MaxExistingOnStart != newS.MaxExistingOnStart

	return s.updateWatcher(newS, needsWatcherRestart)
}

// updateWatcher handles restarting or reconfiguring the watcher based on settings changes.
func (s *Service) updateWatcher(newS models.Settings, needsRestart bool) error {
	if s.watcher == nil {
		return nil
	}
	cfg := watcherConfig(newS, newS.StatsDir)
	running := s.watcher.IsRunning()
	if !needsRestart {
		if !running {
			return s.watcher.UpdateConfig(cfg)
		}
		return nil
	}
	if err := s.watcher.Stop(); err != nil {
		return err
	}
	if err := s.watcher.UpdateConfig(cfg); err != nil {
		return err
	}
	s.watcher.Clear()
	if running {
		return s.watcher.Start()
	}
	return nil
}

// SaveScenarioNote updates the note, sensitivity, and custom target formula for
// a specific scenario.
func (s *Service) SaveScenarioNote(scenario, notes, sens, formula string) error {
	return s.settingsSvc.SaveScenarioNote(scenario, models.ScenarioNote{Notes: notes, Sens: sens, Formula: formula})
}

// watcherConfig is a pure projection. Resolve platform/environment paths before
// calling it, so all three setup paths share the same unit conversions/defaults.
func watcherConfig(current models.Settings, resolvedPath string) models.WatcherConfig {
	return models.WatcherConfig{
		Path:                 resolvedPath,
		DebounceDelay:        time.Duration(constants.DefaultDebounceDelayMs) * time.Millisecond,
		FallbackPollInterval: time.Duration(constants.DefaultFallbackPollSeconds) * time.Second,
		ParseExistingOnStart: true,
		ParseExistingLimit:   current.MaxExistingOnStart,
	}
}
