package benchmarks

import (
	"math"
	"testing"

	"g00dApp/internal/models"
)

func approxEqual(a, b float64) bool {
	return math.Abs(a-b) < 1e-9
}

// makeProgress builds a single-category/single-group BenchmarkProgress from a
// list of (name, score, thresholds) scenarios for use in tests.
func makeProgress(scens ...models.ScenarioProgress) models.BenchmarkProgress {
	return models.BenchmarkProgress{
		Categories: []models.ProgressCategory{{
			Groups: []models.ProgressGroup{{Scenarios: scens}},
		}},
	}
}

func findScenario(p models.BenchmarkProgress, name string) (models.ScenarioProgress, bool) {
	for _, cat := range p.Categories {
		for _, grp := range cat.Groups {
			for _, s := range grp.Scenarios {
				if s.Name == name {
					return s, true
				}
			}
		}
	}
	return models.ScenarioProgress{}, false
}

func TestRecomputeScenarioDerived(t *testing.T) {
	cases := []struct {
		name         string
		score        float64
		thresholds   []float64
		wantProgress float64
		wantRank     int
	}{
		{
			name:         "between first two ranks",
			score:        150,
			thresholds:   []float64{0, 100, 200, 300}, // index 0 is the baseline
			wantProgress: 150.0 / 300.0 * 100.0,
			wantRank:     1, // reached thresholds[1]=100, not thresholds[2]=200
		},
		{
			name:         "meets top threshold exactly (completed)",
			score:        300,
			thresholds:   []float64{0, 100, 200, 300},
			wantProgress: 100,
			wantRank:     3,
		},
		{
			name:         "below first real threshold",
			score:        50,
			thresholds:   []float64{0, 100, 200, 300},
			wantProgress: 50.0 / 300.0 * 100.0,
			wantRank:     0,
		},
		{
			name:         "no thresholds is a no-op guard",
			score:        123,
			thresholds:   nil,
			wantProgress: 0,
			wantRank:     0,
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			s := withScenarioDerived(models.ScenarioProgress{Score: tc.score, Thresholds: tc.thresholds})
			if !approxEqual(s.Progress, tc.wantProgress) {
				t.Errorf("Progress = %v, want %v", s.Progress, tc.wantProgress)
			}
			if s.ScenarioRank != tc.wantRank {
				t.Errorf("ScenarioRank = %d, want %d", s.ScenarioRank, tc.wantRank)
			}
		})
	}
}

func TestApplyLocalScore_RaisesBeatenScore(t *testing.T) {
	prog := makeProgress(models.ScenarioProgress{
		Name:       "Alpha",
		Score:      100,
		Thresholds: []float64{0, 100, 200, 300},
		Progress:   100.0 / 300.0 * 100.0,
	})

	prog, changed := withHigherScores(prog, map[string]float64{"alpha": 250})
	if !changed {
		t.Fatal("expected applyLocalScore to report a change")
	}
	got, _ := findScenario(prog, "Alpha")
	if got.Score != 250 {
		t.Errorf("Score = %v, want 250", got.Score)
	}
	if want := 250.0 / 300.0 * 100.0; !approxEqual(got.Progress, want) {
		t.Errorf("Progress = %v, want %v", got.Progress, want)
	}
	if got.ScenarioRank != 2 {
		t.Errorf("ScenarioRank = %d, want 2", got.ScenarioRank)
	}
}

func TestApplyLocalScore_DoesNotLowerScore(t *testing.T) {
	prog := makeProgress(models.ScenarioProgress{
		Name:       "Alpha",
		Score:      300,
		Thresholds: []float64{0, 100, 200, 300},
	})

	_, changed := withHigherScores(prog, map[string]float64{"alpha": 250})
	if changed {
		t.Fatal("expected no change when local score is lower than cached")
	}
	got, _ := findScenario(prog, "Alpha")
	if got.Score != 300 {
		t.Errorf("Score = %v, want 300 (unchanged)", got.Score)
	}
}

func TestApplyLocalScore_UnknownScenario(t *testing.T) {
	prog := makeProgress(models.ScenarioProgress{Name: "Alpha", Score: 100, Thresholds: []float64{0, 100}})

	_, changed := withHigherScores(prog, map[string]float64{"beta": 999})
	if changed {
		t.Fatal("expected no change for a scenario not in the benchmark")
	}
	got, _ := findScenario(prog, "Alpha")
	if got.Score != 100 {
		t.Errorf("Score = %v, want 100 (unchanged)", got.Score)
	}
}

func TestApplyLocalScore_CaseInsensitiveName(t *testing.T) {
	prog := makeProgress(models.ScenarioProgress{Name: "VT Pasu Intermediate", Score: 100, Thresholds: []float64{0, 200}})

	prog, changed := withHigherScores(prog, map[string]float64{"vt pasu intermediate": 150})
	if !changed {
		t.Fatal("expected case-insensitive name match to update the score")
	}
	got, _ := findScenario(prog, "VT Pasu Intermediate")
	if got.Score != 150 {
		t.Errorf("Score = %v, want 150", got.Score)
	}
}

func TestMergePreserveHigherScores(t *testing.T) {
	// Remote fetch that lags behind local play: lower score for Alpha, higher for Beta.
	remote := makeProgress(
		models.ScenarioProgress{Name: "Alpha", Score: 100, Thresholds: []float64{0, 100, 200, 300}},
		models.ScenarioProgress{Name: "Beta", Score: 500, Thresholds: []float64{0, 400, 600}},
	)
	cached := makeProgress(
		models.ScenarioProgress{Name: "Alpha", Score: 250, Thresholds: []float64{0, 100, 200, 300}},
		models.ScenarioProgress{Name: "Beta", Score: 400, Thresholds: []float64{0, 400, 600}},
	)

	remote, _ = withHigherScores(remote, scenarioScores(cached))

	alpha, _ := findScenario(remote, "Alpha")
	if alpha.Score != 250 {
		t.Errorf("Alpha.Score = %v, want 250 (local best preserved)", alpha.Score)
	}
	if want := 250.0 / 300.0 * 100.0; !approxEqual(alpha.Progress, want) {
		t.Errorf("Alpha.Progress = %v, want %v (recomputed)", alpha.Progress, want)
	}
	beta, _ := findScenario(remote, "Beta")
	if beta.Score != 500 {
		t.Errorf("Beta.Score = %v, want 500 (remote higher wins)", beta.Score)
	}
}

func TestScoresMatchAcrossDecoratedNames(t *testing.T) {
	api := makeProgress(models.ScenarioProgress{Name: "ADAD Trance", Score: 100, Thresholds: []float64{0, 100, 200}})
	local := makeProgress(models.ScenarioProgress{Name: "✦ adad  Trance", Score: 150})
	got, changed := withHigherScores(api, scenarioScores(local))
	if scenario, _ := findScenario(got, "ADAD Trance"); !changed || scenario.Score != 150 {
		t.Fatalf("changed=%v scenario=%+v", changed, scenario)
	}
}

func TestNamesWithoutAKeyDoNotShareScores(t *testing.T) {
	cached := makeProgress(models.ScenarioProgress{Name: "✦", Score: 500})
	remote := makeProgress(models.ScenarioProgress{Name: "★", Score: 1})
	if got, changed := withHigherScores(remote, scenarioScores(cached)); changed {
		t.Fatalf("symbol-only names matched: %+v", got)
	}
}
