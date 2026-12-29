package settings

import (
	"maps"
	"slices"

	"g00dApp/internal/models"
)

// cloneSettings isolates all mutable collections at the service boundary.
func cloneSettings(s models.Settings) models.Settings {
	s.FavoriteBenchmarks = slices.Clone(s.FavoriteBenchmarks)
	s.ScenarioNotes = maps.Clone(s.ScenarioNotes)
	return s
}

// ResetSelection names the independent groups selected for reset.
type ResetSelection struct {
	Config        bool
	Favorites     bool
	ScenarioNotes bool
}

// Reset restores selected groups without changing either input. Configuration
// includes identity overrides; notes and favorites have independent selections.
func Reset(current, defaults models.Settings, selection ResetSelection) models.Settings {
	next := current
	if selection.Config {
		next = defaults
		next.FavoriteBenchmarks = current.FavoriteBenchmarks
		next.ScenarioNotes = current.ScenarioNotes
	}
	if selection.Favorites {
		next.FavoriteBenchmarks = nil
	}
	if selection.ScenarioNotes {
		next.ScenarioNotes = nil
	}
	return cloneSettings(next)
}

// WithConfig applies configuration fields while preserving independently owned
// notes and favorites. A stale configuration form cannot replace newer data.
func WithConfig(current, configuration models.Settings) models.Settings {
	next := cloneSettings(configuration)
	next.FavoriteBenchmarks = slices.Clone(current.FavoriteBenchmarks)
	next.ScenarioNotes = maps.Clone(current.ScenarioNotes)
	return next
}
