package models

type ScenarioRecord struct {
	FilePath string         `json:"filePath"`
	FileName string         `json:"fileName"`
	Stats    map[string]any `json:"stats"`
	Events   [][]string     `json:"events"`
}

// ScenarioScore is a lightweight score entry returned by the last-scores query.
type ScenarioScore struct {
	Score      float64 `json:"score"`
	DatePlayed string  `json:"datePlayed"`
}
