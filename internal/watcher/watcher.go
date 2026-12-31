package watcher

import (
	"cmp"
	"context"
	"maps"
	"math"
	"os"
	"path/filepath"
	goruntime "runtime"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/fsnotify/fsnotify"

	"g00dApp/internal/cache"
	"g00dApp/internal/constants"
	"g00dApp/internal/effects"
	"g00dApp/internal/models"
	"g00dApp/internal/parser"
	"g00dApp/internal/util"
)

// maxScanWorkers caps the startup parse pool regardless of core count. Parsing is
// CPU- and IO-bound; a handful of workers saturates a typical disk without
// spawning an unbounded number of goroutines on many-core machines.
const maxScanWorkers = 8

// Watcher monitors a directory for new stats files and emits events.
type Watcher struct {
	ctx         context.Context
	cfg         models.WatcherConfig
	mu          sync.RWMutex
	run         *watchRun
	lifecycleMu sync.Mutex
	seen        map[string]struct{} // full file path set

	recent    []models.ScenarioRecord
	parseFile func(string) (playCacheEntry, error)

	// Runtime effects are injected at construction, keeping lifecycle tests
	// independent of a running Wails frontend.
	emit   func(string, ...any)
	warnf  func(string, ...any)
	errorf func(string, ...any)

	historyMu sync.Mutex
	histories map[string]map[string]playCacheEntry

	// playCache is the on-disk summary cache (plays.json). It lets warm starts
	// skip re-parsing files whose modtime is unchanged. cacheSvc handles the
	// actual disk read/write and dir resolution (shared with benchmarks.json).
	cacheSvc    *cache.Service
	playCache   map[string]playCacheEntry // nil until loaded
	playCacheMu sync.Mutex

	// training summarizes every stats file for GetTrainingStats (training.json).
	training   trainingCache
	trainingMu sync.Mutex

	onScenarioParsed func(models.ScenarioRecord)
}

// New returns a new Watcher with the given config. cacheSvc may be nil, in which
// case the on-disk play cache is disabled and every start parses from raw files.
func New(ctx context.Context, fx effects.Effects, cfg models.WatcherConfig, cacheSvc *cache.Service) *Watcher {
	w := &Watcher{
		ctx:       ctx,
		cfg:       cfg,
		seen:      make(map[string]struct{}),
		parseFile: parseFile,
		cacheSvc:  cacheSvc,
		emit:      fx.Emit,
		warnf:     fx.Warnf,
		errorf:    fx.Errorf,
	}
	if cacheSvc != nil {
		cacheSvc.RegisterOnClear(w.forgetTraining)
		cacheSvc.RegisterOnClear(w.forgetPlays)
	}
	return w
}

// watchRun exclusively owns cancellation and fsnotify resources for one run.
// The single loop owns debounce deadlines and live parsing, so no timer callback
// can mutate a restarted watcher. Stop joins this loop and its startup workers.
type watchRun struct {
	ctx         context.Context
	cancel      context.CancelFunc
	done        chan struct{}
	initialized chan struct{}
	fs          *fsnotify.Watcher
	cfg         models.WatcherConfig
}

// Start begins watching and waits for the initial ordered scan. Stop can cancel
// and join that scan even before startup completes.
func (w *Watcher) Start() {
	w.lifecycleMu.Lock()
	run := w.startLocked()
	w.lifecycleMu.Unlock()
	<-run.initialized
}

// Reconfigure drops everything read so far and starts over with cfg. It waits for
// the new initial scan as Start does.
func (w *Watcher) Reconfigure(cfg models.WatcherConfig) {
	w.lifecycleMu.Lock()
	w.stopLocked()
	w.mu.Lock()
	w.cfg = cfg
	w.seen = make(map[string]struct{})
	w.recent = nil
	w.mu.Unlock()
	w.forgetPlays()
	run := w.startLocked()
	w.lifecycleMu.Unlock()
	<-run.initialized
}

// startLocked returns the current run, starting one if there is none.
func (w *Watcher) startLocked() *watchRun {
	w.mu.Lock()
	if run := w.run; run != nil {
		w.mu.Unlock()
		return run
	}
	ctx, cancel := context.WithCancel(w.ctx)
	run := &watchRun{ctx: ctx, cancel: cancel, done: make(chan struct{}), initialized: make(chan struct{}), cfg: w.cfg}
	fw, err := fsnotify.NewWatcher()
	if err == nil {
		if err = fw.Add(w.cfg.Path); err != nil {
			_ = fw.Close()
		} else {
			run.fs = fw
		}
	}
	if err != nil {
		w.warnf("fsnotify setup failed, falling back to polling: %v", err)
	}
	w.run = run
	w.mu.Unlock()
	w.emit(constants.EventWatcherStarted, map[string]string{"path": run.cfg.Path})
	go w.watch(run)
	return run
}

func (w *Watcher) Stop() {
	w.lifecycleMu.Lock()
	defer w.lifecycleMu.Unlock()
	w.stopLocked()
}

// stopLocked is called with lifecycleMu held, never with mu held. Joining here
// ensures config, clear, and the next start cannot overlap old parsing/events.
func (w *Watcher) stopLocked() {
	w.mu.RLock()
	run := w.run
	w.mu.RUnlock()
	if run == nil {
		return
	}
	run.cancel()
	<-run.done
	w.mu.Lock()
	w.run = nil
	w.mu.Unlock()
}

func (w *Watcher) SetOnScenarioParsed(fn func(models.ScenarioRecord)) {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.onScenarioParsed = fn
}

func (w *Watcher) forgetPlays() {
	w.historyMu.Lock()
	defer w.historyMu.Unlock()
	w.playCacheMu.Lock()
	defer w.playCacheMu.Unlock()
	w.playCache = nil
	w.histories = nil
}

func (w *Watcher) watch(run *watchRun) {
	defer close(run.done)
	defer run.cancel()
	defer func() {
		if run.fs != nil {
			_ = run.fs.Close()
		}
	}()
	_ = w.scanOnceContext(run.ctx, true)
	close(run.initialized)
	if run.ctx.Err() != nil {
		return
	}
	debounce := run.cfg.DebounceDelay
	if debounce <= 0 {
		debounce = time.Duration(constants.DefaultDebounceDelayMs) * time.Millisecond
	}
	interval := run.cfg.FallbackPollInterval
	if interval <= 0 {
		interval = time.Duration(constants.DefaultFallbackPollSeconds) * time.Second
	}
	ticker := time.NewTicker(interval)
	defer ticker.Stop()
	var events <-chan fsnotify.Event
	var failures <-chan error
	if run.fs != nil {
		events = run.fs.Events
		failures = run.fs.Errors
	}
	pending := make(map[string]time.Time)
	var ready <-chan time.Time
	arm := func() {
		ready = nil
		if len(pending) > 0 {
			next := slices.MinFunc(slices.Collect(maps.Values(pending)), time.Time.Compare)
			ready = time.After(time.Until(next))
		}
	}
	for {
		select {
		case <-run.ctx.Done():
			return
		case event, ok := <-events:
			if !ok {
				events = nil
				continue
			}
			if event.Op&(fsnotify.Create|fsnotify.Write) == 0 || !isKovaaksStatsFile(filepath.Base(event.Name)) {
				continue
			}
			if !w.known(event.Name) {
				pending[event.Name] = time.Now().Add(debounce)
				arm()
			}
		case err, ok := <-failures:
			if !ok {
				failures = nil
				continue
			}
			w.warnf("fsnotify error: %v", err)
		case now := <-ready:
			for path, deadline := range pending {
				if !deadline.After(now) {
					delete(pending, path)
					w.processNewFileContext(run.ctx, path)
				}
			}
			arm()
		case <-ticker.C:
			_ = w.scanOnceContext(run.ctx, false)
		}
	}
}

func (w *Watcher) processNewFileContext(ctx context.Context, fullPath string) {
	if ctx.Err() != nil || w.known(fullPath) {
		return
	}
	plays := w.parsePlays(ctx, []statsPath{{fullPath, modTimeOf(fullPath)}})
	if plays[0] != nil && w.applyParsedContext(ctx, *plays[0]) {
		w.cachePut(*plays[0])
	}
}

// modTimeOf returns a file's modtime in unix nanos, or 0 when it cannot be read.
func modTimeOf(path string) int64 {
	info, err := os.Stat(path)
	if err != nil {
		return 0
	}
	return info.ModTime().UnixNano()
}

func (w *Watcher) applyParsedContext(ctx context.Context, play playCacheEntry) bool {
	rec := play.record()
	w.mu.Lock()
	if ctx.Err() != nil {
		w.mu.Unlock()
		return false
	}
	if _, known := w.seen[rec.FilePath]; known {
		w.mu.Unlock()
		return false
	}
	w.seen[rec.FilePath] = struct{}{}
	w.recent = append(w.recent, cloneRecord(rec))
	// A limit of 0 keeps every parsed run.
	if limit := w.cfg.ParseExistingLimit; limit > 0 && len(w.recent) > limit {
		w.recent = w.recent[len(w.recent)-limit:]
	}
	callback := w.onScenarioParsed
	w.mu.Unlock()
	if callback != nil {
		callback(cloneRecord(rec))
	}
	w.emit(constants.EventScenarioAdded, rec)
	return true
}

// known reports whether a file was already applied, or skipped by the startup limit.
func (w *Watcher) known(path string) bool {
	w.mu.RLock()
	defer w.mu.RUnlock()
	_, ok := w.seen[path]
	return ok
}

func (w *Watcher) config() models.WatcherConfig {
	w.mu.RLock()
	defer w.mu.RUnlock()
	return w.cfg
}

// --- helpers ---

// scanOnceContext lists the folder and applies newly discovered files in play order.
func (w *Watcher) scanOnceContext(ctx context.Context, includeAll bool) error {
	if ctx.Err() != nil {
		return ctx.Err()
	}
	cfg := w.config()
	// Unless a full scan is forced, skip files we've already processed. This avoids
	// expensive regex parsing on thousands of files every poll interval.
	skip := w.known
	if includeAll {
		skip = nil
	}
	files, err := listScenarioFiles(cfg.Path, skip)
	if err != nil {
		return err
	}
	// Oldest first, by play date and not filename.
	slices.SortStableFunc(files, func(a, b scenarioFile) int { return a.info.DatePlayed.Compare(b.info.DatePlayed) })
	// If includeAll with a limit, restrict to last N files
	if includeAll && cfg.ParseExistingLimit > 0 && len(files) > cfg.ParseExistingLimit {
		// mark older files as seen so we don't parse them later
		older := files[:len(files)-cfg.ParseExistingLimit]
		w.mu.Lock()
		for _, f := range older {
			w.seen[f.path] = struct{}{}
		}
		w.mu.Unlock()
		// keep only the last N files for parsing now
		files = files[len(files)-cfg.ParseExistingLimit:]
	}

	// Startup/full scan: parse the batch concurrently (cache-hits skip the parse)
	// and apply results in the original sorted order. Only this path is
	// parallelized; the live fsnotify path stays one-at-a-time.
	if includeAll {
		w.scanBatchContext(ctx, files)
		return nil
	}

	// Incremental poll: surface newly discovered files one at a time.
	for _, f := range files {
		w.processNewFileContext(ctx, f.path)
	}
	return nil
}

// scanBatchContext reads a sorted batch of stats files, taking unchanged ones from
// the caches, and applies them sequentially in that order.
func (w *Watcher) scanBatchContext(ctx context.Context, files []scenarioFile) {
	if len(files) == 0 {
		return
	}
	plays := make(map[string]playCacheEntry, len(files))
	archives := make(map[string]map[string]playCacheEntry)
	var missing []statsPath
	for _, f := range files {
		modTime := modTimeOf(f.path)
		e, ok := w.cachedPlay(f.path, modTime)
		if !ok {
			file := historyFile(filepath.Dir(f.path), f.info.ScenarioName)
			if archives[file] == nil {
				w.historyMu.Lock()
				archives[file] = maps.Clone(w.loadHistory(file))
				w.historyMu.Unlock()
			}
			e, ok = archives[file][f.path]
			ok = ok && entryFresh(e, modTime)
		}
		if ok {
			plays[f.path] = e
		} else {
			missing = append(missing, statsPath{f.path, modTime})
		}
	}
	for _, play := range w.parsePlays(ctx, missing) {
		if play != nil { // else it failed or vanished; the next scan retries it
			plays[play.FilePath] = *play
		}
	}

	// Keep exactly what this scan applied, which prunes the cache to the same
	// newest-N bound.
	applied := make(map[string]playCacheEntry, len(files))
	for _, f := range files {
		if play, ok := plays[f.path]; ok && w.applyParsedContext(ctx, play) {
			applied[f.path] = play
		}
	}
	w.playCacheMu.Lock()
	defer w.playCacheMu.Unlock()
	if ctx.Err() == nil && (len(archives) > 0 || len(applied) != len(w.playCache)) {
		w.playCache = applied
		w.savePlaysLocked()
	}
}

// parsePlays parses files on a bounded worker pool. Results line up with files; nil
// marks one that could not be parsed.
func (w *Watcher) parsePlays(ctx context.Context, files []statsPath) []*playCacheEntry {
	out := make([]*playCacheEntry, len(files))
	next := make(chan int)
	var wg sync.WaitGroup
	for range min(goruntime.NumCPU(), maxScanWorkers, len(files)) {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for i := range next {
				play, err := w.parseFile(files[i].path)
				if err != nil {
					w.errorf("parse error for %s: %v", files[i].path, err)
					continue
				}
				play.ModTime = files[i].modTime
				out[i] = &play
			}
		}()
	}
	for i := range files {
		if ctx.Err() != nil {
			break
		}
		next <- i
	}
	close(next)
	wg.Wait()
	return out
}

func (w *Watcher) cachedPlay(path string, modNanos int64) (playCacheEntry, bool) {
	w.playCacheMu.Lock()
	defer w.playCacheMu.Unlock()
	w.ensurePlaysLocked()
	e, ok := w.playCache[path]
	return e, ok && entryFresh(e, modNanos)
}

func (w *Watcher) ensurePlaysLocked() {
	if w.playCache == nil {
		w.playCache = w.readPlays(playCacheFileName)
	}
}

// cachePut upserts a single freshly-parsed play (live path) and saves.
func (w *Watcher) cachePut(play playCacheEntry) {
	w.playCacheMu.Lock()
	defer w.playCacheMu.Unlock()
	w.ensurePlaysLocked()
	w.playCache[play.FilePath] = play
	w.savePlaysLocked()
}

// savePlaysLocked prunes the cache to the same newest-N set the startup scan uses,
// so memory stays bounded too, and rewrites plays.json.
func (w *Watcher) savePlaysLocked() {
	entries := boundedEntries(w.playCache, w.config().ParseExistingLimit)
	w.playCache = byPath(entries)
	w.writePlays(playCacheFileName, entries)
}

// readPlays loads a file of cached plays. Anything unusable (missing, malformed or
// from another schema version) is empty, so the plays are parsed again.
func (w *Watcher) readPlays(file string) map[string]playCacheEntry {
	var data playCacheFile
	if w.cacheSvc != nil {
		if err := w.cacheSvc.Load(file, &data); err != nil && !os.IsNotExist(err) {
			w.warnf("%s unreadable, re-parsing its stats files: %v", file, err)
		}
	}
	if data.SchemaVersion != playCacheSchemaVersion {
		return make(map[string]playCacheEntry)
	}
	return byPath(data.Entries)
}

func (w *Watcher) writePlays(file string, entries []playCacheEntry) {
	if w.cacheSvc == nil {
		return
	}
	if err := w.cacheSvc.Save(file, playCacheFile{playCacheSchemaVersion, entries}); err != nil {
		w.warnf("failed to write %s: %v", file, err)
	}
}

// augmentStats derives and normalizes additional fields on a parsed stats map
// (Accuracy, Real Avg TTK, cm/360, Date Played, Duration) using the filename
// info and per-kill events. It mutates stats in place.
func augmentStats(info parser.FilenameInfo, stats map[string]any, events [][]string) {
	// Augment stats with derived fields
	stats["Date Played"] = info.DatePlayed.Format(time.RFC3339)
	// Accuracy = Hit Count / (Hit Count + Miss Count)
	var hit, miss float64
	if v, ok := stats["Hit Count"]; ok {
		hit = util.ToFloat(v)
	}
	if v, ok := stats["Miss Count"]; ok {
		miss = util.ToFloat(v)
	}
	denom := hit + miss
	if denom > 0 {
		stats["Accuracy"] = hit / denom
	} else {
		stats["Accuracy"] = 0.0
	}

	// Real Avg TTK = average time between consecutive kill events (in seconds)
	if len(events) >= 2 {
		var times []time.Time
		for _, row := range events {
			if len(row) < 2 {
				continue
			}
			if t, ok := parseTODOnDate(row[1], info.DatePlayed); ok {
				times = append(times, t)
			}
		}
		if len(times) >= 2 {
			var sum time.Duration
			for i := 1; i < len(times); i++ {
				dt := times[i].Sub(times[i-1])
				if dt > 0 {
					sum += dt
				}
			}
			intervals := len(times) - 1
			if intervals > 0 {
				stats["Real Avg TTK"] = sum.Seconds() / float64(intervals)
			}
		}
	}

	// Always set, for filtering and charts; 0 means unknown.
	scale, _ := stats["Sens Scale"].(string)
	stats["cm/360"] = cm360(scale, util.ToFloat(stats["Horiz Sens"]))

	// Calculate duration
	start, end := deriveScenarioWindow(info.DatePlayed, stats, events)
	if !start.IsZero() && !end.IsZero() {
		duration := end.Sub(start).Seconds()
		stats["Duration"] = duration
	}
}

// cm360 returns the horizontal sensitivity of a run recorded in cm/360, or 0
// (unknown) for any other scale or an unusable value.
func cm360(scale string, horizSens float64) float64 {
	if scale != "cm/360" || !(horizSens > 0) || math.IsInf(horizSens, 1) {
		return 0
	}
	return horizSens
}

func parseFile(fullPath string) (playCacheEntry, error) {
	name := filepath.Base(fullPath)
	info, err := parser.ParseFilename(name)
	if err != nil {
		return playCacheEntry{}, err
	}
	events, stats, err := parser.ParseStatsFile(fullPath)
	if err != nil {
		return playCacheEntry{}, err
	}
	augmentStats(info, stats, events)
	return playCacheEntry{FilePath: fullPath, FileName: name, Stats: stats, Training: summarizeRun(info, stats, events)}, nil
}

// deriveScenarioWindow attempts to compute the [start, end] timespan of a scenario.
// end is taken from the filename timestamp (DatePlayed). Start prefers the
// "Challenge Start" key in stats, falling back to the first event timestamp.
func deriveScenarioWindow(end time.Time, stats map[string]any, events [][]string) (time.Time, time.Time) {
	// Try stats["Challenge Start"] first
	var start time.Time
	if v, ok := stats["Challenge Start"]; ok {
		if s, ok := v.(string); ok {
			if t, ok := parseTODOnDate(s, end); ok {
				start = t
			}
		}
	}
	// Do NOT use "Fight Time" directly: its units vary and often represent active time, not total duration.
	// Fallback to the first event timestamp's time-of-day
	if start.IsZero() && len(events) > 0 && len(events[0]) > 1 {
		ts := events[0][1]
		if t, ok := parseTODOnDate(ts, end); ok {
			start = t
		}
	}
	// Final fallback: assume a 60s scenario
	if start.IsZero() {
		start = end.Add(-60 * time.Second)
	}
	// If start ended up after end (e.g., crossed midnight), shift by -1 day
	if start.After(end) {
		start = start.AddDate(0, 0, -1)
	}
	return start, end
}

// parseTODOnDate parses a clock time string onto the provided date.
func parseTODOnDate(s string, date time.Time) (time.Time, bool) {
	// Support common formats with/without fractional seconds
	layouts := []string{
		"15:04:05.000000",
		"15:04:05.000",
		"15:04:05",
	}
	for _, layout := range layouts {
		if t, err := time.ParseInLocation(layout, s, time.Local); err == nil {
			return time.Date(date.Year(), date.Month(), date.Day(), t.Hour(), t.Minute(), t.Second(), t.Nanosecond(), date.Location()), true
		}
	}
	return time.Time{}, false
}

// GetPlayCounts returns a map of scenario name -> total play count
// by scanning all filenames in the stats directory (no CSV parsing).
func (w *Watcher) GetPlayCounts() map[string]int {
	files, err := listScenarioFiles(w.config().Path, nil)
	if err != nil {
		return nil
	}
	counts := make(map[string]int)
	for _, f := range files {
		counts[f.info.ScenarioName]++
	}
	return counts
}

// scenarioFile is a stats file identified by its filename alone.
type scenarioFile struct {
	path string
	info parser.FilenameInfo
}

// listScenarioFiles returns the stats files directly in dir, in filename order,
// without those skip reports. A nil skip keeps every file; otherwise it is asked
// before the filename is parsed.
func listScenarioFiles(dir string, skip func(path string) bool) ([]scenarioFile, error) {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil, err
	}
	var files []scenarioFile
	for _, e := range entries {
		path := filepath.Join(dir, e.Name())
		if e.IsDir() || (skip != nil && skip(path)) {
			continue
		}
		if info, err := parser.ParseFilename(e.Name()); err == nil {
			files = append(files, scenarioFile{path: path, info: info})
		}
	}
	return files, nil
}

// matchingScenarioFiles discovers only filenames; callers apply their limit
// before opening CSV data. Equal play timestamps have a deterministic path tie.
func matchingScenarioFiles(dir, scenarioName string) ([]scenarioFile, error) {
	files, err := listScenarioFiles(dir, nil)
	if err != nil {
		return nil, err
	}
	matches := filesForScenario(files, scenarioName)
	slices.SortFunc(matches, func(a, b scenarioFile) int {
		return cmp.Or(b.info.DatePlayed.Compare(a.info.DatePlayed), cmp.Compare(a.path, b.path))
	})
	return matches, nil
}

// filesForScenario returns the files recorded under exactly name or, when there
// are none, those whose name differs only as NormalizeScenarioKey allows:
// benchmarks and stats filenames can spell one scenario differently.
func filesForScenario(files []scenarioFile, name string) []scenarioFile {
	exact := filterFiles(files, func(f scenarioFile) bool { return f.info.ScenarioName == name })
	key := util.NormalizeScenarioKey(name)
	if len(exact) > 0 || key == "" {
		return exact
	}
	return filterFiles(files, func(f scenarioFile) bool { return util.NormalizeScenarioKey(f.info.ScenarioName) == key })
}

func filterFiles(files []scenarioFile, keep func(scenarioFile) bool) []scenarioFile {
	var kept []scenarioFile
	for _, f := range files {
		if keep(f) {
			kept = append(kept, f)
		}
	}
	return kept
}

// GetLastScores returns the last `limit` scores for a specific scenario by
// scanning the stats directory for matching filenames, sorting by date, and
// parsing only the needed files. Results are ordered newest-first.
func (w *Watcher) GetLastScores(scenarioName string, limit int) []models.ScenarioScore {
	matches, err := matchingScenarioFiles(w.config().Path, scenarioName)
	if err != nil {
		return nil
	}
	if limit > 0 && len(matches) > limit {
		matches = matches[:limit]
	}
	records := w.readHistory(matches)
	scores := make([]models.ScenarioScore, 0, len(records))
	for _, r := range records {
		date, _ := r.Stats["Date Played"].(string)
		scores = append(scores, models.ScenarioScore{Score: util.ToFloat(r.Stats["Score"]), DatePlayed: date})
	}
	return scores
}

// GetScenarioHistory returns the full play history for a specific scenario by
// scanning the stats directory for matching filenames, sorting newest-first, and
// parsing each match. Unlike GetRecent it is not bounded by ParseExistingLimit,
// so play counts agree with GetPlayCounts. Derived stats are those of parseFile.
func (w *Watcher) GetScenarioHistory(scenarioName string) []models.ScenarioRecord {
	matches, err := matchingScenarioFiles(w.config().Path, scenarioName)
	if err != nil {
		return nil
	}

	return w.readHistory(matches)
}

func cloneRecord(rec models.ScenarioRecord) models.ScenarioRecord {
	rec.Stats = maps.Clone(rec.Stats)
	return rec
}

// GetRecent returns up to limit most recent scenarios.
func (w *Watcher) GetRecent(limit int) []models.ScenarioRecord {
	w.mu.RLock()
	defer w.mu.RUnlock()
	total := len(w.recent)
	if total == 0 {
		return nil
	}
	if limit <= 0 || limit > total {
		limit = total
	}
	out := make([]models.ScenarioRecord, limit)
	// Return most-recent-first: copy from the end backwards
	for i := 0; i < limit; i++ {
		out[i] = cloneRecord(w.recent[total-1-i])
	}
	return out
}

// isKovaaksStatsFile reports whether a filename looks like a Kovaak's exported stats csv.
func isKovaaksStatsFile(name string) bool {
	lower := strings.ToLower(name)
	return strings.HasSuffix(lower, " stats.csv")
}
