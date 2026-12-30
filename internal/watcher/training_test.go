package watcher

import (
	"context"
	"fmt"
	"math"
	"os"
	"path/filepath"
	"reflect"
	"testing"
	"time"

	"g00dApp/internal/cache"
	"g00dApp/internal/effects"
	"g00dApp/internal/models"
	"g00dApp/internal/parser"
)

func at(t *testing.T, value string) time.Time {
	t.Helper()
	parsed, err := time.ParseInLocation(time.DateTime, value, time.Local)
	if err != nil {
		t.Fatal(err)
	}
	return parsed
}

func ptr(v float64) *float64 { return &v }

func TestTrainingTime(t *testing.T) {
	const end = "2025-10-27 20:14:23"
	kills := [][]string{{"1", "20:13:33.900"}, {"2", "20:14:00.000"}}
	tests := []struct {
		name    string
		end     string
		stats   map[string]any
		events  [][]string
		start   string
		seconds float64
	}{
		{"sub-second start still measures whole seconds", end, map[string]any{"Challenge Start": "20:13:23.930"}, kills, "2025-10-27 20:13:23", 60},
		{"pauses are excluded", end, map[string]any{"Challenge Start": "20:13:03.0", "Pause Duration": 20.5}, nil, "2025-10-27 20:13:03", 59.5},
		{"pause longer than the run is not negative", end, map[string]any{"Challenge Start": "20:13:23", "Pause Duration": 900}, nil, "2025-10-27 20:13:23", 0},
		{"a run across midnight starts the day before", "2025-10-28 00:00:30", map[string]any{"Challenge Start": "23:59:30.100"}, nil, "2025-10-27 23:59:30", 60},
		{"first kill when there is no challenge start", end, map[string]any{}, kills, "2025-10-27 20:13:33", 50},
		{"a start just after the end is skew, not yesterday", end, map[string]any{"Challenge Start": "20:14:25", "Fight Time": 12}, nil, "2025-10-27 20:14:11", 12},
		{"fight time when no start is known", end, map[string]any{"Fight Time": 36.0}, nil, "2025-10-27 20:13:47", 36},
		{"nothing usable counts no time", end, map[string]any{"Fight Time": math.NaN()}, nil, end, 0},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			start, seconds := trainingTime(at(t, tt.end), tt.stats, tt.events)
			if !start.Equal(at(t, tt.start)) || seconds != tt.seconds {
				t.Fatalf("got %s, %v; want %s, %v", start, seconds, tt.start, tt.seconds)
			}
		})
	}
}

func TestSummarizeRun(t *testing.T) {
	info := parser.FilenameInfo{ScenarioName: "From Filename", DatePlayed: at(t, "2025-10-28 00:00:30")}

	got := summarizeRun(info, 7, map[string]any{"Scenario": "✦ Named", "Score": 12, "Challenge Start": "23:59:30"}, nil)
	want := trainingRun{ModTime: 7, Scenario: "✦ Named", Day: "2025-10-27", Seconds: 60, Score: ptr(12)}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %+v, want %+v", got, want)
	}

	// A numeric scenario name is coerced by the parser, so the filename is used.
	// NaN cannot be sent as JSON, so it must not count as a score.
	got = summarizeRun(info, 7, map[string]any{"Scenario": 1234, "Score": math.NaN()}, nil)
	if got.Scenario != "From Filename" || got.Score != nil {
		t.Fatalf("got %+v", got)
	}
}

func TestChronologicalRuns(t *testing.T) {
	got := chronologicalRuns(map[string]trainingRun{
		"A - Challenge - 2025.01.02-09.00.00 Stats.csv": {Scenario: "A", ModTime: 1},
		"Z - Challenge - 2025.01.01-23.00.00 Stats.csv": {Scenario: "Z", ModTime: 2},
		"B - Challenge - 2025.01.02-09.00.00 Stats.csv": {Scenario: "B", ModTime: 3},
		"C - Challenge - 2025.01.02-08.00.00 Stats.csv": {Scenario: "C", ModTime: 4},
	})
	want := []trainingRun{{Scenario: "Z", ModTime: 2}, {Scenario: "C", ModTime: 4}, {Scenario: "A", ModTime: 1}, {Scenario: "B", ModTime: 3}}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %+v, want %+v", got, want)
	}
}

func TestTrainingRecordsIncludeTimeOnTiesAndLowerScores(t *testing.T) {
	stats := summarizeTraining([]trainingRun{
		{Scenario: "A", Day: "2025-01-01", Seconds: 60, Score: ptr(10)},
		{Scenario: "A", Day: "2025-01-01", Seconds: 60, Score: ptr(10)},
		{Scenario: "A", Day: "2025-01-01", Seconds: 20, Score: ptr(5)},
		{Scenario: "A", Day: "2025-01-01", Seconds: 30, Score: ptr(11)},
	}, 0)
	want := []models.TrainingRecord{
		{Scenario: "A", Date: "2025-01-01", Score: 10, Seconds: 60},
		{Scenario: "A", Date: "2025-01-01", Score: 11, Seconds: 170},
	}
	if !reflect.DeepEqual(stats.Records, want) {
		t.Fatalf("got %+v, want %+v", stats.Records, want)
	}
}

func TestSummarizeTraining(t *testing.T) {
	got := summarizeTraining([]trainingRun{
		{Scenario: "C", Day: "2025-01-01", Seconds: 90, Score: ptr(-5)},
		{Scenario: "B", Day: "2025-01-02", Seconds: 60, Score: ptr(10)},
		{Scenario: "A", Day: "2025-01-02", Seconds: 60},
		{Scenario: "C", Day: "2025-01-02", Seconds: 30, Score: ptr(-1)},
	}, 3)
	want := models.TrainingStats{
		Scenarios: []models.ScenarioTraining{
			{Name: "C", Runs: 2, Seconds: 120, AvgScore: ptr(-3), BestScore: ptr(-1)},
			{Name: "A", Runs: 1, Seconds: 60},
			{Name: "B", Runs: 1, Seconds: 60, AvgScore: ptr(10), BestScore: ptr(10)},
		},
		Days: []models.TrainingDay{
			{Date: "2025-01-01", Runs: 1, Seconds: 90},
			{Date: "2025-01-02", Runs: 3, Seconds: 150},
		},
		Records: []models.TrainingRecord{
			{Scenario: "C", Date: "2025-01-01", Score: -5, Seconds: 90},
			{Scenario: "B", Date: "2025-01-02", Score: 10, Seconds: 150},
			{Scenario: "C", Date: "2025-01-02", Score: -1, Seconds: 240},
		},
		SkippedFiles: 3,
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %+v, want %+v", got, want)
	}
}

func TestPartitionTrainingRuns(t *testing.T) {
	cached := map[string]trainingRun{"same": {ModTime: 1}, "changed": {ModTime: 1}, "deleted": {ModTime: 1}}
	fresh, stale := partitionTrainingRuns([]statsFile{{"same", 1}, {"changed", 2}, {"new", 1}}, cached)
	if !reflect.DeepEqual(fresh, map[string]trainingRun{"same": {ModTime: 1}}) {
		t.Fatalf("fresh = %v", fresh)
	}
	if !reflect.DeepEqual(stale, []statsFile{{"changed", 2}, {"new", 1}}) {
		t.Fatalf("stale = %v", stale)
	}
}

func writeRun(t *testing.T, dir, name, start string) string {
	t.Helper()
	path := filepath.Join(dir, name)
	body := fmt.Sprintf("Kill #,Timestamp\n\nScore:,100\nScenario:,A\nChallenge Start:,%s\n", start)
	if err := os.WriteFile(path, []byte(body), 0o600); err != nil {
		t.Fatal(err)
	}
	return path
}

func trainingWatcher(dir string, cacheSvc *cache.Service) *Watcher {
	// A recent-runs limit of 1 must not bound lifetime stats.
	cfg := models.WatcherConfig{Path: dir, ParseExistingLimit: 1}
	return New(context.Background(), effects.Discard(), cfg, cacheSvc)
}

func totals(t *testing.T, w *Watcher) (runs int, seconds float64, skipped int) {
	t.Helper()
	stats, err := w.GetTrainingStats()
	if err != nil {
		t.Fatal(err)
	}
	for _, d := range stats.Days {
		runs += d.Runs
		seconds += d.Seconds
	}
	return runs, seconds, stats.SkippedFiles
}

func TestGetTrainingStats_FollowsFolderAndReusesCache(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	dir := t.TempDir()
	first := writeRun(t, dir, "A - Challenge - 2025.01.01-10.01.00 Stats.csv", "10:00:00")
	writeRun(t, dir, "A - Challenge - 2025.01.02-10.01.00 Stats.csv", "10:00:00")
	writeRun(t, dir, "not a run Stats.csv", "10:00:00")

	w := trainingWatcher(dir, cache.NewService())
	if runs, seconds, skipped := totals(t, w); runs != 2 || seconds != 120 || skipped != 1 {
		t.Fatalf("first scan: %d runs, %v s, %d skipped", runs, seconds, skipped)
	}

	// Change a file's content but keep its modtime: only a re-parse would notice.
	info, err := os.Stat(first)
	if err != nil {
		t.Fatal(err)
	}
	writeRun(t, dir, filepath.Base(first), "10:00:30")
	if err := os.Chtimes(first, info.ModTime(), info.ModTime()); err != nil {
		t.Fatal(err)
	}
	cacheSvc := cache.NewService()
	restarted := trainingWatcher(dir, cacheSvc)
	if _, seconds, _ := totals(t, restarted); seconds != 120 {
		t.Fatalf("a restart should reuse training.json, got %v s", seconds)
	}

	if err := cacheSvc.ClearAll(); err != nil {
		t.Fatal(err)
	}
	if _, seconds, _ := totals(t, restarted); seconds != 90 {
		t.Fatalf("clearing the cache should re-parse, got %v s", seconds)
	}

	writeRun(t, dir, "A - Challenge - 2025.01.03-10.01.00 Stats.csv", "10:00:00")
	if err := os.Remove(first); err != nil {
		t.Fatal(err)
	}
	if runs, seconds, _ := totals(t, restarted); runs != 2 || seconds != 120 {
		t.Fatalf("after add and delete: %d runs, %v s", runs, seconds)
	}
}

func TestGetTrainingStats_CacheBelongsToOneFolder(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	const name = "A - Challenge - 2025.01.01-10.01.00 Stats.csv"
	dirs := []string{t.TempDir(), t.TempDir()}
	stamp := at(t, "2025-01-01 10:01:00")
	for i, start := range []string{"10:00:00", "10:00:30"} {
		if err := os.Chtimes(writeRun(t, dirs[i], name, start), stamp, stamp); err != nil {
			t.Fatal(err)
		}
	}
	w := trainingWatcher(dirs[0], cache.NewService())
	totals(t, w)
	if err := w.UpdateConfig(models.WatcherConfig{Path: dirs[1]}); err != nil {
		t.Fatal(err)
	}
	if _, seconds, _ := totals(t, w); seconds != 30 {
		t.Fatalf("second folder reported %v s, want 30", seconds)
	}
}

func TestGetTrainingStats_MissingFolderIsAnError(t *testing.T) {
	w := trainingWatcher(filepath.Join(t.TempDir(), "missing"), nil)
	if _, err := w.GetTrainingStats(); err == nil {
		t.Fatal("expected an error")
	}
}

// Expected values come from an independent script run over the same sample files,
// which include UTF-16 files (scenario names with symbols) alongside UTF-8 ones.
func TestGetTrainingStats_SampleFolder(t *testing.T) {
	stats, err := trainingWatcher(statsTestdataDir(t), nil).GetTrainingStats()
	if err != nil {
		t.Fatal(err)
	}
	wantDays := []models.TrainingDay{
		{Date: "2025-10-02", Runs: 42, Seconds: 2520},
		{Date: "2025-10-26", Runs: 5, Seconds: 300},
		{Date: "2025-10-27", Runs: 4, Seconds: 240},
		{Date: "2025-10-30", Runs: 10, Seconds: 600},
		{Date: "2025-11-02", Runs: 22, Seconds: 1320},
	}
	if !reflect.DeepEqual(stats.Days, wantDays) {
		t.Fatalf("days = %+v", stats.Days)
	}
	top := stats.Scenarios[0]
	if len(stats.Scenarios) != 10 || top.Name != "VT Ground Intermediate S5" || top.Runs != 26 || top.Seconds != 1560 {
		t.Fatalf("%d scenarios, top %+v", len(stats.Scenarios), top)
	}
}

func TestRatingRunsUseCompletionTimeAndMeasuredChallengeDuration(t *testing.T) {
	dir := t.TempDir()
	for name, extra := range map[string]string{
		"Z - Challenge - 2026.01.02-00.00.11 Stats.csv": "Score:,927.5\nScenario:,✦ Z - Hard\nChallenge Start:,23:58:55.500\nPause Duration:,3\n",
		"A - Challenge - 2026.01.02-10.01.00 Stats.csv": "Score:,0\nFight Time:,60\n",
		"B - Challenge - 2026.01.02-13.01.00 Stats.csv": "Score:,unknown\n",
	} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte("Kill #,Timestamp\n\n"+extra), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	w := trainingWatcher(dir, nil)
	if _, err := w.GetTrainingStats(); err != nil {
		t.Fatal(err)
	}
	got, err := w.GetRatingRuns()
	if err != nil {
		t.Fatal(err)
	}
	want := []models.RatingRun{
		{Name: "✦ Z - Hard", Date: "2026-01-02 00:00:11", Score: 927.5, Seconds: 72.5},
		{Name: "A", Date: "2026-01-02 10:01:00", Score: 0},
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %+v, want %+v", got, want)
	}
}

func TestRatingRunsFollowImportsAndReportMissingFolder(t *testing.T) {
	dir := t.TempDir()
	w := trainingWatcher(dir, nil)
	writeRun(t, dir, "A - Challenge - 2026.01.02-10.01.00 Stats.csv", "10:00:00")
	if got, err := w.GetRatingRuns(); err != nil || len(got) != 1 {
		t.Fatalf("initial scan: %+v, %v", got, err)
	}
	writeRun(t, dir, "A - Challenge - 2026.01.01-10.01.00 Stats.csv", "10:00:00")
	if got, err := w.GetRatingRuns(); err != nil || len(got) != 2 || got[0].Date != "2026-01-01 10:01:00" {
		t.Fatalf("after import: %+v, %v", got, err)
	}
	if _, err := trainingWatcher(filepath.Join(dir, "missing"), nil).GetRatingRuns(); err == nil {
		t.Fatal("missing folder should report an error")
	}
}
