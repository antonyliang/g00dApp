package models

// RatingRun is the compact set of fields needed to replay a scored run.
type RatingRun struct {
	Name    string  `json:"name"`
	Date    string  `json:"date"` // local completion time, YYYY-MM-DD HH:MM:SS
	Score   float64 `json:"score"`
	Seconds float64 `json:"seconds,omitempty"` // excludes pauses, omitted without a challenge start
}

// TrainingStats summarizes every run in the stats folder, not just the recent
// runs held in memory. Totals and averages derive from Days.
type TrainingStats struct {
	// Scenarios is ordered by time played, longest first.
	Scenarios []ScenarioTraining `json:"scenarios"`
	// Days holds only days with at least one run, oldest first.
	Days []TrainingDay `json:"days"`
	// Records holds each scenario's first score and subsequent personal bests, oldest first.
	Records []TrainingRecord `json:"records"`
	// SkippedFiles counts stats files that could not be read or parsed.
	SkippedFiles int `json:"skippedFiles"`
}

// ScenarioTraining is the all-time training volume and scores of one scenario.
type ScenarioTraining struct {
	Name    string  `json:"name"`
	Runs    int     `json:"runs"`
	Seconds float64 `json:"seconds"`
	// AvgScore and BestScore are nil when no run recorded a score.
	AvgScore  *float64 `json:"avgScore,omitempty"`
	BestScore *float64 `json:"bestScore,omitempty"`
}

// TrainingDay is the training volume of one local calendar day.
type TrainingDay struct {
	// Date is YYYY-MM-DD, the day the runs started on.
	Date    string  `json:"date"`
	Runs    int     `json:"runs"`
	Seconds float64 `json:"seconds"`
}

// TrainingRecord marks a personal best on the local day the run started.
type TrainingRecord struct {
	Scenario string  `json:"scenario"`
	Date     string  `json:"date"`
	Score    float64 `json:"score"`
	// Seconds includes all active training across scenarios through this run.
	Seconds float64 `json:"seconds"`
}
