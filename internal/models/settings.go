package models

// Settings represents persisted application settings.
type Settings struct {
	SteamIDOverride    string                  `json:"steamIdOverride,omitempty"`
	StatsDir           string                  `json:"statsDir"`
	SessionGapMinutes  int                     `json:"sessionGapMinutes"`
	FavoriteBenchmarks []string                `json:"favoriteBenchmarks,omitempty"`
	MaxExistingOnStart int                     `json:"maxExistingOnStart"`
	ScenarioNotes      map[string]ScenarioNote `json:"scenarioNotes,omitempty"`
}

// ScenarioNote stores scenario notes, sensitivity, and the raw or decay target formula.
type ScenarioNote struct {
	Notes   string `json:"notes"`
	Sens    string `json:"sens"`
	Formula string `json:"formula,omitempty"`
}
