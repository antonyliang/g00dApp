package watcher

import (
	"cmp"
	"maps"
	"math"
	"os"
	"path/filepath"

	"slices"
	"strings"

	"time"

	"g00dApp/internal/models"
	"g00dApp/internal/parser"
	"g00dApp/internal/util"
)

// trainingCacheFileName holds one small summary per stats file. Unlike plays.json
// it is unbounded, so lifetime totals only parse each file once.
const trainingCacheFileName = "training.json"

// trainingCacheSchemaVersion must be bumped whenever the compact index stores
// different values, so previously cached summaries are recomputed.
const trainingCacheSchemaVersion = 2

const (
	// clockSkew is how far a start may trail the filename timestamp before it is
	// taken to be from the previous day.
	clockSkew = 5 * time.Second
	maxRunLen = 24 * time.Hour
)

// trainingRun is what the lifetime stats need from one stats file.
type trainingRun struct {
	ModTime          int64    `json:"modTime"` // unix nanos; the freshness key
	Scenario         string   `json:"scenario"`
	Day              string   `json:"day"` // YYYY-MM-DD the run started on
	Seconds          float64  `json:"seconds"`
	Score            *float64 `json:"score,omitempty"`
	Completed        string   `json:"completed,omitempty"`
	ChallengeSeconds float64  `json:"challengeSeconds,omitempty"`
}

// trainingCache is the serialized shape of training.json. Runs is keyed by file
// name within Dir and is never mutated once published.
type trainingCache struct {
	SchemaVersion int                    `json:"schemaVersion"`
	Dir           string                 `json:"dir"`
	Runs          map[string]trainingRun `json:"runs"`
}

// statsFile names a stats file and the modtime it was listed with.
type statsFile struct {
	name    string
	modTime int64
}

// GetTrainingStats summarizes every run in the stats folder. The first call
// parses the whole folder; later calls only parse new or changed files.
func (w *Watcher) GetTrainingStats() (models.TrainingStats, error) {
	runs, skipped, err := w.trainingRuns()
	if err != nil {
		return models.TrainingStats{}, err
	}
	return summarizeTraining(runs, skipped), nil
}

// GetRatingRuns shares the lifetime index with Statistics. Use completion
// times rather than training days to preserve the order around midnight.
func (w *Watcher) GetRatingRuns() ([]models.RatingRun, error) {
	runs, _, err := w.trainingRuns()
	if err != nil {
		return nil, err
	}
	scored := make([]models.RatingRun, 0, len(runs))
	for _, r := range runs {
		if r.Score != nil && r.Completed != "" {
			scored = append(scored, models.RatingRun{Name: r.Scenario, Date: r.Completed, Score: *r.Score, Seconds: r.ChallengeSeconds})
		}
	}
	return scored, nil
}

func (w *Watcher) trainingRuns() ([]trainingRun, int, error) {
	dir := w.config().Path
	// Held throughout so overlapping calls wait for one scan instead of repeating it.
	w.trainingMu.Lock()
	defer w.trainingMu.Unlock()

	files, err := listStatsFiles(dir)
	if err != nil {
		return nil, 0, err
	}
	cached := w.loadTrainingRunsLocked(dir)
	fresh, stale := partitionTrainingRuns(files, cached)
	parsed := w.parseTrainingRuns(dir, stale)
	runs := maps.Clone(fresh)
	maps.Copy(runs, parsed)

	if len(parsed) > 0 || len(fresh) != len(cached) {
		w.saveTrainingRunsLocked(dir, runs)
	}
	return chronologicalRuns(runs), len(files) - len(runs), nil
}

// loadTrainingRunsLocked returns the cached runs for dir, or none when the cache
// is missing, unreadable, outdated, or describes another folder.
func (w *Watcher) loadTrainingRunsLocked(dir string) map[string]trainingRun {
	if w.training.Dir == dir && w.training.Runs != nil {
		return w.training.Runs
	}
	if w.cacheSvc == nil || !w.cacheSvc.Exists(trainingCacheFileName) {
		return nil
	}
	var stored trainingCache
	if err := w.cacheSvc.Load(trainingCacheFileName, &stored); err != nil {
		w.warnf("training cache unreadable, re-parsing stats files: %v", err)
		return nil
	}
	if stored.SchemaVersion != trainingCacheSchemaVersion || stored.Dir != dir {
		return nil
	}
	w.training = stored
	return stored.Runs
}

func (w *Watcher) saveTrainingRunsLocked(dir string, runs map[string]trainingRun) {
	w.training = trainingCache{SchemaVersion: trainingCacheSchemaVersion, Dir: dir, Runs: runs}
	if w.cacheSvc == nil {
		return
	}
	if err := w.cacheSvc.Save(trainingCacheFileName, w.training); err != nil {
		w.warnf("failed to write training cache: %v", err)
	}
}

// forgetTraining drops the in-memory summaries when the user clears the cache.
func (w *Watcher) forgetTraining() {
	w.trainingMu.Lock()
	defer w.trainingMu.Unlock()
	w.training = trainingCache{}
}

func listStatsFiles(dir string) ([]statsFile, error) {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil, err
	}
	files := make([]statsFile, 0, len(entries))
	for _, e := range entries {
		if e.IsDir() || !isKovaaksStatsFile(e.Name()) {
			continue
		}
		info, err := e.Info()
		if err != nil {
			continue // removed since the listing
		}
		files = append(files, statsFile{name: e.Name(), modTime: info.ModTime().UnixNano()})
	}
	return files, nil
}

// partitionTrainingRuns splits files into those with an up-to-date cached run and
// those that need parsing. Cached runs whose file is gone appear in neither. Pure.
func partitionTrainingRuns(files []statsFile, cached map[string]trainingRun) (fresh map[string]trainingRun, stale []statsFile) {
	fresh = make(map[string]trainingRun, len(files))
	for _, f := range files {
		if run, ok := cached[f.name]; ok && run.ModTime == f.modTime {
			fresh[f.name] = run
		} else {
			stale = append(stale, f)
		}
	}
	return fresh, stale
}

// Reuse the same augmented plays as Trainer. Keep training.json as a compact
// index so a warm Statistics view needs no full history reads.
func (w *Watcher) parseTrainingRuns(dir string, files []statsFile) map[string]trainingRun {
	groups := make(map[string][]historyRequest)
	for _, f := range files {
		info, err := parser.ParseFilename(f.name)
		if err != nil {
			continue
		}
		file := historyFile(filepath.Clean(dir), info.ScenarioName)
		groups[file] = append(groups[file], historyRequest{filepath.Join(dir, f.name), f.modTime})
	}
	runs := make(map[string]trainingRun, len(files))
	for file, requests := range groups {
		entries := w.historyEntries(file, requests, forTotals)
		for _, e := range entries {
			if e.Training != nil {
				// Enrich the compact index from augmented stats, including
				// older history caches whose training summaries lack these fields.
				run := *e.Training
				if date, ok := e.Stats["Date Played"].(string); ok {
					if end, err := time.Parse(time.RFC3339, date); err == nil {
						run.Completed = end.Format(time.DateTime)
					}
				}
				// Like Trainer, exclude synthetic and fight-time durations.
				if start, ok := e.Stats["Challenge Start"].(string); ok && start != "" {
					run.ChallengeSeconds = nonNegative(util.ToFloat(e.Stats["Duration"]) - util.ToFloat(e.Stats["Pause Duration"]))
				}
				runs[e.FileName] = run
			}
		}
	}
	return runs
}

// summarizeRun projects a parsed stats file onto its training summary. Pure.
func summarizeRun(info parser.FilenameInfo, modTime int64, stats map[string]any, events [][]string) trainingRun {
	scenario := info.ScenarioName
	if s, ok := stats["Scenario"].(string); ok && strings.TrimSpace(s) != "" {
		scenario = s
	}
	start, seconds := trainingTime(info.DatePlayed, stats, events)
	return trainingRun{
		ModTime:  modTime,
		Scenario: scenario,
		Day:      start.Format(time.DateOnly),
		Seconds:  seconds,
		Score:    recordedScore(stats),
	}
}

// recordedScore returns nil for a missing or non-numeric score. Pure.
func recordedScore(stats map[string]any) *float64 {
	switch stats["Score"].(type) {
	case int, float64:
		if score := util.ToFloat(stats["Score"]); isFinite(score) {
			return &score
		}
	}
	return nil
}

// trainingTime returns when a run started and how many seconds were spent in it,
// excluding pauses. The start is "Challenge Start", else the first kill; without
// either, the run lasted its "Fight Time". Pure.
//
// This differs from the "Duration" stat, which includes pauses and assumes 60s
// when no start is known: harmless per run, but wrong when summed over a lifetime.
func trainingTime(end time.Time, stats map[string]any, events [][]string) (time.Time, float64) {
	pause := nonNegative(util.ToFloat(stats["Pause Duration"]))
	challengeStart, _ := stats["Challenge Start"].(string)
	candidates := []string{challengeStart}
	if len(events) > 0 && len(events[0]) > 1 {
		candidates = append(candidates, events[0][1])
	}
	for _, clock := range candidates {
		if start, ok := startBefore(end, clock); ok {
			return start, max(0, end.Sub(start).Seconds()-pause)
		}
	}
	fight := nonNegative(util.ToFloat(stats["Fight Time"]))
	return end.Add(-time.Duration(fight * float64(time.Second))), fight
}

// startBefore places a time of day on the date that puts it before end, moving to
// the previous day when a run crossed midnight. The filename's end time has whole
// seconds, so the start is truncated to match and a 60s run measures 60s. Pure.
func startBefore(end time.Time, clock string) (time.Time, bool) {
	start, ok := parseTODOnDate(strings.TrimSpace(clock), end)
	if !ok {
		return time.Time{}, false
	}
	start = start.Truncate(time.Second)
	if start.After(end.Add(clockSkew)) {
		start = start.AddDate(0, 0, -1)
	}
	elapsed := end.Sub(start)
	return start, elapsed >= 0 && elapsed <= maxRunLen
}

func isFinite(v float64) bool { return !math.IsNaN(v) && !math.IsInf(v, 0) }

func nonNegative(v float64) float64 {
	if !isFinite(v) {
		return 0
	}
	return max(0, v)
}

// chronologicalRuns orders cached runs by completion time. ParseFilename
// already validated each fixed-width timestamp, so compare the suffixes
// directly and break ties by filename. File modification times can change
// when a stats folder is copied.
func chronologicalRuns(runs map[string]trainingRun) []trainingRun {
	const suffix = len("2006.01.02-15.04.05 Stats.csv")
	names := slices.SortedFunc(maps.Keys(runs), func(a, b string) int {
		return cmp.Or(cmp.Compare(a[max(0, len(a)-suffix):], b[max(0, len(b)-suffix):]), cmp.Compare(a, b))
	})
	ordered := make([]trainingRun, len(names))
	for i, name := range names {
		ordered[i] = runs[name]
	}
	return ordered
}

// summarizeTraining totals chronological runs per scenario and per day. Pure.
func summarizeTraining(runs []trainingRun, skipped int) models.TrainingStats {
	byScenario := make(map[string][]trainingRun)
	byDay := make(map[string][]trainingRun)
	best := make(map[string]*float64)
	records := make([]models.TrainingRecord, 0)
	var seconds float64
	for _, run := range runs {
		seconds += run.Seconds
		if previous := best[run.Scenario]; run.Score != nil && (previous == nil || *run.Score > *previous) {
			score := *run.Score
			best[run.Scenario] = &score
			records = append(records, models.TrainingRecord{
				Scenario: run.Scenario, Date: run.Day, Score: score, Seconds: seconds,
			})
		}
		byScenario[run.Scenario] = append(byScenario[run.Scenario], run)
		byDay[run.Day] = append(byDay[run.Day], run)
	}

	scenarios := make([]models.ScenarioTraining, 0, len(byScenario))
	for name, group := range byScenario {
		scenarios = append(scenarios, models.ScenarioTraining{
			Name: name, Runs: len(group), Seconds: totalSeconds(group),
			AvgScore: averageScore(group), BestScore: best[name],
		})
	}
	slices.SortFunc(scenarios, func(a, b models.ScenarioTraining) int {
		return cmp.Or(cmp.Compare(b.Seconds, a.Seconds), cmp.Compare(a.Name, b.Name))
	})

	days := make([]models.TrainingDay, 0, len(byDay))
	for date, group := range byDay {
		days = append(days, models.TrainingDay{Date: date, Runs: len(group), Seconds: totalSeconds(group)})
	}
	slices.SortFunc(days, func(a, b models.TrainingDay) int { return cmp.Compare(a.Date, b.Date) })

	return models.TrainingStats{Scenarios: scenarios, Days: days, Records: records, SkippedFiles: skipped}
}

func totalSeconds(runs []trainingRun) float64 {
	var total float64
	for _, run := range runs {
		total += run.Seconds
	}
	return total
}

// averageScore returns the mean recorded score, or nil if no run has a score.
func averageScore(runs []trainingRun) *float64 {
	var count int
	var sum float64
	for _, run := range runs {
		if run.Score != nil {
			count++
			sum += *run.Score
		}
	}
	if count == 0 {
		return nil
	}
	mean := sum / float64(count)
	return &mean
}
