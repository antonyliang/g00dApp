package benchmarks

import (
	"math"
	"slices"

	"g00dApp/internal/models"
	"g00dApp/internal/util"
)

func cloneProgress(progress models.BenchmarkProgress) models.BenchmarkProgress {
	progress.Ranks = slices.Clone(progress.Ranks)
	progress.Categories = cloneCategories(progress.Categories)
	return progress
}

func cloneCategories(categories []models.ProgressCategory) []models.ProgressCategory {
	out := slices.Clone(categories)
	for i := range out {
		out[i].Groups = slices.Clone(out[i].Groups)
		for j := range out[i].Groups {
			group := &out[i].Groups[j]
			group.Scenarios = slices.Clone(group.Scenarios)
			for k := range group.Scenarios {
				group.Scenarios[k].Thresholds = slices.Clone(group.Scenarios[k].Thresholds)
			}
		}
	}
	return out
}

// withScenarioDerived computes score-derived fields on a value, preserving thresholds.
func withScenarioDerived(scenario models.ScenarioProgress) models.ScenarioProgress {
	if len(scenario.Thresholds) == 0 {
		return scenario
	}
	if maximum := scenario.Thresholds[len(scenario.Thresholds)-1]; maximum > 0 {
		scenario.Progress = scenario.Score / maximum * 100
	}
	scenario.ScenarioRank = 0
	for i := 1; i < len(scenario.Thresholds); i++ {
		if scenario.Score >= scenario.Thresholds[i] {
			scenario.ScenarioRank = i
		}
	}
	return scenario
}

// withHigherScores creates a new snapshot and reports whether any best was raised.
// scores is keyed by util.NormalizeScenarioKey.
func withHigherScores(progress models.BenchmarkProgress, scores map[string]float64) (models.BenchmarkProgress, bool) {
	out := cloneProgress(progress)
	changed := false
	for ci := range out.Categories {
		for gi := range out.Categories[ci].Groups {
			scenarios := out.Categories[ci].Groups[gi].Scenarios
			for si, scenario := range scenarios {
				score, ok := scores[util.NormalizeScenarioKey(scenario.Name)]
				if ok && !math.IsNaN(score) && !math.IsInf(score, 0) && score > scenario.Score {
					scenario.Score = score
					scenarios[si] = withScenarioDerived(scenario)
					changed = true
				}
			}
		}
	}
	return out, changed
}

// scenarioScores returns the best score per util.NormalizeScenarioKey. Names
// without a key are left out: they would all share one entry.
func scenarioScores(progress models.BenchmarkProgress) map[string]float64 {
	scores := make(map[string]float64)
	for _, category := range progress.Categories {
		for _, group := range category.Groups {
			for _, scenario := range group.Scenarios {
				key := util.NormalizeScenarioKey(scenario.Name)
				if key == "" {
					continue
				}
				if previous, ok := scores[key]; !ok || scenario.Score > previous {
					scores[key] = scenario.Score
				}
			}
		}
	}
	return scores
}
