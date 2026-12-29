package models

// Settings represents persisted application settings.
type Settings struct {
	SteamInstallDir    string                  `json:"steamInstallDir"`
	SteamIDOverride    string                  `json:"steamIdOverride,omitempty"`
	StatsDir           string                  `json:"statsDir"`
	SessionGapMinutes  int                     `json:"sessionGapMinutes"`
	Theme              string                  `json:"theme"`
	Font               string                  `json:"font,omitempty"`
	FavoriteBenchmarks []string                `json:"favoriteBenchmarks,omitempty"`
	MaxExistingOnStart int                     `json:"maxExistingOnStart"`
	AutostartEnabled   bool                    `json:"autostartEnabled"`
	ScenarioNotes      map[string]ScenarioNote `json:"scenarioNotes,omitempty"`
}

// ScenarioNote stores scenario notes, sensitivity, and the raw or decay target formula.
type ScenarioNote struct {
	Notes   string `json:"notes"`
	Sens    string `json:"sens"`
	Formula string `json:"formula,omitempty"`
}
