package benchmarks

import (
	"encoding/json"
	"math"
	"reflect"
	"testing"

	"g00dApp/internal/models"
)

func TestScoreTransformsPreserveInputsAndSnapshots(t *testing.T) {
	input := makeProgress(models.ScenarioProgress{Name: "Alpha", Score: 100, Thresholds: []float64{0, 100, 200}})
	input.Ranks = []models.RankDef{{Name: "Bronze"}}
	before, _ := json.Marshal(input)
	for _, score := range []float64{50, 100, 150, math.NaN(), math.Inf(1)} {
		got, changed := withHigherScores(input, map[string]float64{"alpha": score})
		if changed != (score == 150) {
			t.Fatalf("changed for %v = %v", score, changed)
		}
		if score == 150 {
			scenario, _ := findScenario(got, "Alpha")
			if scenario.Score != 150 || scenario.ScenarioRank != 1 || scenario.Progress != 75 {
				t.Fatalf("derived = %+v", scenario)
			}
		}
		got.Ranks[0].Name = "changed"
		got.Categories[0].Groups[0].Scenarios[0].Thresholds[0] = 9
		got.Categories[0].Groups[0].Name = "changed"
		after, _ := json.Marshal(input)
		if string(before) != string(after) {
			t.Fatal("score output aliases its input")
		}
	}
	scores := scenarioScores(makeProgress(models.ScenarioProgress{Name: "Alpha", Score: 200}, models.ScenarioProgress{Name: "ALPHA", Score: 100}, models.ScenarioProgress{Name: "Beta", Score: 0}))
	if !reflect.DeepEqual(scores, map[string]float64{"alpha": 200, "beta": 0}) {
		t.Fatalf("scores = %v", scores)
	}
	empty := models.ScenarioProgress{Score: 50, Progress: 12, ScenarioRank: 4}
	if got := withScenarioDerived(empty); !reflect.DeepEqual(got, empty) {
		t.Fatalf("missing thresholds changed: %+v", got)
	}
}
func TestInitialBaselineBoundaries(t *testing.T) {
	for _, test := range []struct {
		thresholds []float64
		want       float64
	}{
		{nil, 0}, {[]float64{100}, 0}, {[]float64{100, 150, 250}, 25}, {[]float64{10, 20, 30}, 0},
		{[]float64{100, 100, 90}, 0}, {[]float64{100, 120, 110, 150}, 70}, {[]float64{100, math.Inf(1)}, 0},
	} {
		if got := initialThresholdBaselineGo(test.thresholds); got != test.want {
			t.Errorf("baseline(%v)=%v want %v", test.thresholds, got, test.want)
		}
	}
}
func TestOrderedProgressDecodeAndMetadata(t *testing.T) {
	raw := `{"unknown":{"nested":[1,2]},"categories":{"z":{"title":"ignored","scenarios":{"Zulu":{"score":12345,"scenario_rank":1,"rank_maxes":[100,200]},"Alpha":{"score":5000,"rank_maxes":[100,200],"extra":true}}},"a":{"scenarios":{"Middle":{"score":20000,"rank_maxes":[100,200]}}}},"ranks":[{"name":"no rank"},{"name":"Bronze","color":"remote"},{"name":"Silver"}],"overall_rank":2,"benchmark_progress":31.5}`
	scenarios, ranks, overall, progress, err := parseProgressTokens(raw)
	if err != nil {
		t.Fatal(err)
	}
	if len(scenarios) != 3 || scenarios[0].Name != "Zulu" || scenarios[1].Name != "Alpha" || scenarios[2].Name != "Middle" {
		t.Fatalf("wire order lost: %+v", scenarios)
	}
	if scenarios[0].Score != 123.45 || !approxEqual(scenarios[0].Progress, 61.725) || !reflect.DeepEqual(scenarios[0].Thresholds, []float64{0, 100, 200}) || overall != 2 || progress != 31.5 {
		t.Fatalf("decode fields: %+v %d %v", scenarios[0], overall, progress)
	}
	difficulty := &models.BenchmarkDifficulty{RankColors: map[string]string{" bronze ": " local "}, Categories: []models.BenchmarkCategory{{CategoryName: "First", Subcategories: []models.BenchmarkSubcategory{{SubcategoryName: "one", ScenarioCount: 1}, {SubcategoryName: "negative", ScenarioCount: -1}}}, {CategoryName: "Second", Subcategories: []models.BenchmarkSubcategory{{ScenarioCount: 1}}}}}
	definitions := mergeRankDefs(ranks, difficulty)
	if !reflect.DeepEqual(definitions, []models.RankDef{{Name: "Bronze", Color: "local"}, {Name: "Silver", Color: "#60a5fa"}}) {
		t.Fatalf("rank definitions=%v", definitions)
	}
	grouped := groupScenariosByMeta(scenarios, difficulty)
	if grouped[0].Name != "First" || grouped[0].Groups[0].Scenarios[0].Name != "Zulu" || len(grouped[0].Groups[1].Scenarios) != 0 || grouped[1].Groups[1].Scenarios[0].Name != "Middle" {
		t.Fatalf("metadata grouping = %+v", grouped)
	}
	difficulty.Categories[0].Subcategories[0].ScenarioCount = 99
	grouped = groupScenariosByMeta(scenarios, difficulty)
	if len(grouped[0].Groups[0].Scenarios) != 3 {
		t.Fatal("oversized metadata count did not clamp")
	}
	if got := groupScenariosByMeta(scenarios, nil); len(got) != 1 || len(got[0].Groups[0].Scenarios) != 3 {
		t.Fatal("missing metadata should retain all scenarios")
	}
}
func TestProgressDecodeMalformedAndMissingSections(t *testing.T) {
	for _, raw := range []string{`[]`, `{"categories":[]}`, `{"categories":{"a":[]}}`, `{"categories":{"a":{"scenarios":[]}}}`, `{"categories":{"a":{"scenarios":{"x":0}}}}`, `{"categories":{"a":{"scenarios":{"x":{"score":{}}}}}}`, `{"ranks":{}}`, `{"overall_rank":{}}`, `{} {}`, `{"overall_rank":1.5}`, `{"benchmark_progress":1e999}`, `{"categories":{"a":{"scenarios":{"x":{"score":1e999}}}}}`, `{"categories":{"a":{"scenarios":{"x":{"scenario_rank":1.5}}}}}`, `{"categories":{"a":{"scenarios":{"x":{"rank_maxes":[1e999]}}}}}`, `{"categories":`} {
		if _, _, _, _, err := parseProgressTokens(raw); err == nil {
			t.Errorf("accepted malformed %s", raw)
		}
	}
	scenarios, _, _, _, err := parseProgressTokens(`{"unknown":[1,2]}`)
	if err != nil || len(scenarios) != 0 {
		t.Fatalf("missing optional sections = %+v,%v", scenarios, err)
	}
}
