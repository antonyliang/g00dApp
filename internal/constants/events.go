package constants

// Event names used for runtime.EventsEmit
const (
	// Benchmark events
	EventBenchmarkProgressUpdated = "benchmark:progress:updated"
	EventBenchmarkProgressPrefix  = "benchmark:progress:" // + benchmarkId
	EventBenchmarkCatalogUpdated  = "benchmark:catalog:updated"

	// Watcher/Scenario events
	EventWatcherStarted = "watcher:started"
	EventScenarioAdded  = "scenario:added"
)
