package constants

const (
	// Default UI/analysis values
	DefaultSessionGapMinutes  = 20
	DefaultMaxExistingOnStart = 1000

	// Watcher defaults
	DefaultDebounceDelayMs     = 300 // ms to wait after last write event before parsing
	DefaultFallbackPollSeconds = 30  // safety-net poll interval inside fsnotify loop
)
