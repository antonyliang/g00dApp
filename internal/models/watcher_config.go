package models

import "time"

type WatcherConfig struct {
	Path                 string
	DebounceDelay        time.Duration
	FallbackPollInterval time.Duration
	ParseExistingOnStart bool
	ParseExistingLimit   int
}
