package main

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"sync/atomic"
	"time"

	"github.com/wailsapp/wails/v2/pkg/runtime"

	"g00dApp/internal/autostart"
	"g00dApp/internal/benchmarks"
	"g00dApp/internal/cache"
	"g00dApp/internal/constants"
	"g00dApp/internal/effects"
	"g00dApp/internal/models"
	"g00dApp/internal/process"
	appsettings "g00dApp/internal/settings"
	"g00dApp/internal/tracking"
)

// autostartService registers the app to start on login.
type autostartService interface {
	Enable(args string) error
	Disable() error
}

// App struct
type App struct {
	ctx            context.Context
	trackingSvc    *tracking.Service
	settingsSvc    *appsettings.Service
	benchmarkSvc   *benchmarks.Service
	cacheSvc       *cache.Service
	autostartSvc   autostartService
	processWatcher *process.Watcher
	watcherCancel  context.CancelFunc
	isQuitting     atomic.Bool
	installing     atomic.Bool
}

// NewApp creates a new App application struct
func NewApp() *App { return &App{} }

// startup is called when the app starts. The context is saved
// so we can call the runtime methods
func (a *App) startup(ctx context.Context) {
	a.ctx = ctx
	runtime.LogInfo(a.ctx, "g00dApp app starting up")

	// Initialize Settings Service
	a.settingsSvc = appsettings.NewService()
	if err := a.settingsSvc.Load(); err != nil {
		// Error level, because main.go hides anything lower. The service keeps the
		// unreadable file so notes and favorites can be recovered.
		runtime.LogErrorf(a.ctx, "settings load failed, using defaults: %v", err)
	}
	settings := a.settingsSvc.Get()

	// Initialize Core Services
	a.cacheSvc = cache.NewService()
	// Initialize Domain Services
	a.benchmarkSvc = benchmarks.NewService(a.settingsSvc, a.cacheSvc)
	a.trackingSvc = tracking.NewService(a.ctx, effects.Wails(a.ctx), a.settingsSvc, a.benchmarkSvc, a.cacheSvc)

	// Initialize Autostart Service
	a.autostartSvc = autostart.NewService()

	// Initialize Process Watcher if enabled
	if settings.AutostartEnabled {
		a.startProcessWatcher()
	}

	// Auto-start watcher
	if err := a.trackingSvc.StartWatcher(""); err != nil {
		runtime.LogWarningf(a.ctx, "Auto-start watcher failed: %v", err)
	}

	// Sync the public catalog independently of Steam and player progress.
	// Offline launches keep using the last saved or built-in catalog.
	go func() {
		if _, err := a.SyncBenchmarkCatalog(); err != nil {
			runtime.LogWarningf(a.ctx, "benchmark catalog sync failed: %v", err)
		}
	}()

	// Wait for an explicit player ID before warming the progress cache.
	if !validSteamID(settings.SteamIDOverride) {
		return
	}
	go func() {
		time.Sleep(1 * time.Second)
		_, err := a.benchmarkSvc.GetAllBenchmarkProgresses()
		if err != nil {
			runtime.LogErrorf(a.ctx, "benchmark cache sync failed: %v", err)
		}
	}()
}

// StartWatcher begins monitoring the given directory for new Kovaak's CSV files.
func (a *App) StartWatcher(path string) error {
	return a.trackingSvc.StartWatcher(path)
}

// StopWatcher stops the watcher if running.
func (a *App) StopWatcher() error {
	return a.trackingSvc.StopWatcher()
}

// GetRecentScenarios returns most recent parsed scenarios, up to optional limit.
func (a *App) GetRecentScenarios(limit int) []models.ScenarioRecord {
	return a.trackingSvc.GetRecent(limit)
}

// GetScenarioPlayCounts returns a map of scenario name -> total play count from all files.
func (a *App) GetScenarioPlayCounts() map[string]int {
	return a.trackingSvc.GetPlayCounts()
}

// GetRatingRuns returns the lifetime scored run history for Aim Rating.
func (a *App) GetRatingRuns() ([]models.RatingRun, error) {
	return a.trackingSvc.GetRatingRuns()
}

// GetTrainingStats returns all-time training volume per scenario and per day,
// from every local stats file.
func (a *App) GetTrainingStats() (models.TrainingStats, error) {
	return a.trackingSvc.GetTrainingStats()
}

// GetLastScenarioScores returns the last 10 scores for a given scenario from local stats files.
func (a *App) GetLastScenarioScores(scenarioName string) []models.ScenarioScore {
	return a.trackingSvc.GetLastScores(scenarioName, 10)
}

// GetScenarioHistory returns the full (unbounded) play history for a given
// scenario from local stats files.
func (a *App) GetScenarioHistory(scenarioName string) []models.ScenarioRecord {
	return a.trackingSvc.GetScenarioHistory(scenarioName)
}

// GetBenchmarks returns the benchmark catalog in effect (built in, or synced from evxl.app).
func (a *App) GetBenchmarks() ([]models.Benchmark, error) {
	return a.benchmarkSvc.GetBenchmarks()
}

// catalogSyncTimeout bounds a catalog sync from evxl.app end to end: dozens of
// script downloads on a slow connection.
const catalogSyncTimeout = 3 * time.Minute

// GetBenchmarkCatalogStatus says which benchmark catalog is in effect: built in, or synced from evxl.app.
func (a *App) GetBenchmarkCatalogStatus() (models.CatalogStatus, error) {
	return a.benchmarkSvc.CatalogStatus()
}

// SyncBenchmarkCatalog replaces the benchmark catalog with evxl.app's current
// list, without rebuilding the app. Benchmarks evxl.app no longer lists are
// dropped.
func (a *App) SyncBenchmarkCatalog() (models.CatalogSyncResult, error) {
	ctx, cancel := context.WithTimeout(a.ctx, catalogSyncTimeout)
	defer cancel()
	res, err := a.benchmarkSvc.SyncCatalog(ctx)
	if err != nil {
		return models.CatalogSyncResult{}, err
	}
	runtime.EventsEmit(a.ctx, constants.EventBenchmarkCatalogUpdated)
	return res, nil
}

// ResetBenchmarkCatalog discards the synced catalog and reverts to the built-in one.
func (a *App) ResetBenchmarkCatalog() error {
	if err := a.benchmarkSvc.ResetCatalog(); err != nil {
		return err
	}
	runtime.EventsEmit(a.ctx, constants.EventBenchmarkCatalogUpdated)
	return nil
}

// GetBenchmarkProgress returns a structured benchmark progress model for the given benchmarkId.
func (a *App) GetBenchmarkProgress(benchmarkId int) (models.BenchmarkProgress, error) {
	// 1. Try to get from cache (or fetch if missing)
	data, cached, err := a.benchmarkSvc.GetBenchmarkProgress(benchmarkId, true)
	if err != nil {
		return models.BenchmarkProgress{}, err
	}

	// 2. Trigger background refresh (if it was cached)
	if cached {
		go func() {
			// The service callback owns publication of the fresh result.
			if _, _, err := a.benchmarkSvc.GetBenchmarkProgress(benchmarkId, false); err != nil {
				runtime.LogWarningf(a.ctx, "benchmark refresh failed: %v", err)
			}
		}()
	}

	return data, nil
}

// GetAllBenchmarkProgresses returns progress for all benchmarks, using cache if available.
func (a *App) GetAllBenchmarkProgresses() (models.BulkBenchmarkProgress, error) {
	return bulkProgressResponse(a.benchmarkSvc.GetAllBenchmarkProgresses())
}

// RefreshAllBenchmarkProgresses includes failures without discarding successful progress.
func (a *App) RefreshAllBenchmarkProgresses() (models.BulkBenchmarkProgress, error) {
	return bulkProgressResponse(a.benchmarkSvc.RefreshAllBenchmarkProgresses())
}

func bulkProgressResponse(progresses map[int]models.BenchmarkProgress, err error) (models.BulkBenchmarkProgress, error) {
	result := models.BulkBenchmarkProgress{Progresses: progresses, Failures: map[int]string{}}
	if result.Progresses == nil {
		result.Progresses = map[int]models.BenchmarkProgress{}
	}
	var partial *benchmarks.BulkProgressError
	if errors.As(err, &partial) {
		for id, message := range partial.Failures {
			result.Failures[id] = message
		}
		// Keep non-fetch failures (such as persistence) visible to the caller as well.
		if err != partial {
			result.Failures[0] = err.Error()
		}
		return result, nil
	}
	if err != nil && len(result.Progresses) > 0 {
		result.Failures[0] = err.Error()
		return result, nil
	}
	return result, err
}

// --- Settings IPC ---

// GetSettings returns the current settings.
func (a *App) GetSettings() models.Settings {
	return a.settingsSvc.Get()
}

func validSteamID(id string) bool {
	id = strings.TrimSpace(id)
	return len(id) == 17 && strings.Trim(id, "0123456789") == ""
}

// UpdateSettings updates settings and persists them; applies to watcher if needed.
func (a *App) UpdateSettings(s models.Settings) error {
	s.SteamIDOverride = strings.TrimSpace(s.SteamIDOverride)
	if !validSteamID(s.SteamIDOverride) {
		return errors.New("enter your 17-digit Steam ID")
	}
	return a.trackingSvc.UpdateSettings(s)
}

// Favorites helpers
func (a *App) GetFavoriteBenchmarks() []string {
	return a.settingsSvc.GetFavoriteBenchmarks()
}

func (a *App) SetFavoriteBenchmarks(ids []string) error {
	return a.settingsSvc.SetFavoriteBenchmarks(ids)
}

// ResetSettings resets settings to application defaults and applies them immediately.
func (a *App) ResetSettings(resetConfig, resetFavorites, resetScenarioNotes bool) error {
	selection := appsettings.ResetSelection{Config: resetConfig, Favorites: resetFavorites, ScenarioNotes: resetScenarioNotes}
	if err := a.trackingSvc.ResetSettings(appsettings.Default(), selection); err != nil {
		return err
	}
	if !resetConfig {
		return nil
	}
	newSettings := a.settingsSvc.Get()
	if newSettings.AutostartEnabled {
		if err := a.autostartSvc.Enable("--monitor"); err != nil {
			return err
		}
		a.startProcessWatcher()
	} else {
		if err := a.autostartSvc.Disable(); err != nil {
			return err
		}
		a.stopProcessWatcher()
	}
	return nil
}

// --- App metadata ---

// GetVersion returns the current application version.
func (a *App) GetVersion() string {
	return constants.AppVersion
}

// GetDefaultSettings returns the application's default settings (sanitized).
func (a *App) GetDefaultSettings() models.Settings {
	return appsettings.Sanitize(appsettings.Default())
}

// SaveScenarioNote persists a user note, sensitivity, and custom target formula for a scenario.
func (a *App) SaveScenarioNote(scenario, notes, sens, formula string) error {
	return a.trackingSvc.SaveScenarioNote(scenario, notes, sens, formula)
}

// ClearCache clears the application cache.
func (a *App) ClearCache() error {
	// This triggers callbacks registered via cache.RegisterOnClear
	if err := a.cacheSvc.ClearAll(); err != nil {
		return err
	}
	return nil
}

// --- Autostart & Monitoring ---

func (a *App) SetAutostart(enabled bool) error {
	if err := a.settingsSvc.SetAutostartEnabled(enabled); err != nil {
		return err
	}

	if enabled {
		if err := a.autostartSvc.Enable("--monitor"); err != nil {
			return fmt.Errorf("failed to enable autostart: %w", err)
		}
		a.startProcessWatcher()
	} else {
		if err := a.autostartSvc.Disable(); err != nil {
			return fmt.Errorf("failed to disable autostart: %w", err)
		}
		a.stopProcessWatcher()
	}
	return nil
}

func (a *App) startProcessWatcher() {
	if a.watcherCancel != nil {
		return // Already running
	}
	ctx, cancel := context.WithCancel(a.ctx)
	a.watcherCancel = cancel

	a.processWatcher = process.NewWatcher(constants.KovaaksProcessName, func() {
		runtime.WindowShow(a.ctx)
		if runtime.Environment(a.ctx).Platform == "windows" {
			// Briefly set always on top to grab focus, then disable
			runtime.WindowSetAlwaysOnTop(a.ctx, true)
			go func() {
				time.Sleep(500 * time.Millisecond)
				runtime.WindowSetAlwaysOnTop(a.ctx, false)
			}()
		}
	}, nil)
	go a.processWatcher.Start(ctx)
}

func (a *App) stopProcessWatcher() {
	if a.watcherCancel != nil {
		a.watcherCancel()
		a.watcherCancel = nil
		a.processWatcher = nil
	}
}

// QuitApp sets the quitting flag and exits.
func (a *App) QuitApp() {
	a.isQuitting.Store(true)
	runtime.Quit(a.ctx)
}

// ShowWindow brings the window to front.
func (a *App) ShowWindow() {
	runtime.WindowShow(a.ctx)
}

func (a *App) shouldRunInBackground() bool {
	if a.isQuitting.Load() {
		return false
	}
	return a.settingsSvc.Get().AutostartEnabled
}

func (a *App) hideWindow() {
	runtime.WindowHide(a.ctx)
}
