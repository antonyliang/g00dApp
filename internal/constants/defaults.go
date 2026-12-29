package constants

const (
	// Default UI/analysis values
	DefaultSessionGapMinutes  = 20
	DefaultTheme              = "dark"
	DefaultFont               = "montserrat"
	DefaultMaxExistingOnStart = 1000

	// Watcher defaults
	DefaultDebounceDelayMs     = 300 // ms to wait after last write event before parsing
	DefaultFallbackPollSeconds = 30  // safety-net poll interval inside fsnotify loop

	// Kovaak's process information
	KovaaksProcessName = "FPSAimTrainer.exe"
)
