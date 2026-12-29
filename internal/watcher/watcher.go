package watcher

import (
	"context"
	"errors"
	"math"
	"os"
	"path/filepath"
	goruntime "runtime"
	"slices"
	"sort"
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
	running     bool
	run         *watchRun
	lifecycleMu sync.Mutex
	seen        map[string]struct{} // full file path set

	recent    []models.ScenarioRecord
	parseFile func(string) (models.ScenarioRecord, error)

	// Runtime effects are injected at construction, keeping lifecycle tests
	// independent of a running Wails frontend.
	emit   func(string, ...any)
	warnf  func(string, ...any)
	errorf func(string, ...any)

	// parseCache caches parsed stats files keyed by full path, used by
	// GetScenarioHistory to avoid re-parsing unchanged files across calls.
	parseCache   map[string]cachedParse
	parseCacheMu sync.Mutex

	// playCache is the on-disk summary cache (plays.json). It lets warm starts
	// skip re-parsing files whose modtime is unchanged. cacheSvc handles the
	// actual disk read/write and dir resolution (shared with benchmarks.json).
	cacheSvc        *cache.Service
	playCache       map[string]playCacheEntry
	playCacheMu     sync.Mutex
	playCacheLoaded bool

	// training summarizes every stats file for GetTrainingStats (training.json).
	training   trainingCache
	trainingMu sync.Mutex

	onScenarioParsed func(models.ScenarioRecord)
}

// cachedParse holds a parsed file's already-augmented stats along with the
// file's modification time so we can detect when re-parsing is needed. We do not
// retain the per-kill event table: it is only an input to augmentStats and can
// be large, so caching it would multiply the memory a long history needs.
type cachedParse struct {
	modTime time.Time
	stats   map[string]any
}

// New returns a new Watcher with the given config. cacheSvc may be nil, in which
// case the on-disk play cache is disabled and every start parses from raw files.
func New(ctx context.Context, fx effects.Effects, cfg models.WatcherConfig, cacheSvc *cache.Service) *Watcher {
	w := &Watcher{
		ctx:        ctx,
		cfg:        cfg,
		seen:       make(map[string]struct{}),
		parseCache: make(map[string]cachedParse),
		playCache:  make(map[string]playCacheEntry),
		parseFile:  parseFile,
		cacheSvc:   cacheSvc,
		emit:       fx.Emit,
		warnf:      fx.Warnf,
		errorf:     fx.Errorf,
	}
	if cacheSvc != nil {
		cacheSvc.RegisterOnClear(w.forgetTraining)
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
func (w *Watcher) Start() error {
	w.lifecycleMu.Lock()
	w.mu.Lock()
	if w.run != nil {
		run := w.run
		w.mu.Unlock()
		w.lifecycleMu.Unlock()
		<-run.initialized
		return nil
	}
	cfg := w.cfg
	ctx, cancel := context.WithCancel(w.ctx)
	run := &watchRun{ctx: ctx, cancel: cancel, done: make(chan struct{}), initialized: make(chan struct{}), cfg: cfg}
	fw, err := fsnotify.NewWatcher()
	if err == nil {
		if err = fw.Add(cfg.Path); err != nil {
			_ = fw.Close()
		} else {
			run.fs = fw
		}
	}
	if err != nil {
		w.warnf("fsnotify setup failed, falling back to polling: %v", err)
	}
	w.run = run
	w.running = true
	w.mu.Unlock()
	w.emit(constants.EventWatcherStarted, map[string]string{"path": cfg.Path})
	go w.watch(run)
	w.lifecycleMu.Unlock()
	<-run.initialized
	return nil
}

func (w *Watcher) Stop() error {
	w.lifecycleMu.Lock()
	defer w.lifecycleMu.Unlock()
	w.stopLocked()
	return nil
}

// stopLocked is called with lifecycleMu held, never with mu held. Joining here
// ensures config, clear, and the next start cannot overlap old parsing/events.
func (w *Watcher) stopLocked() {
	w.mu.Lock()
	run := w.run
	if run == nil {
		w.mu.Unlock()
		return
	}
	w.running = false
	run.cancel()
	w.mu.Unlock()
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

func (w *Watcher) Clear() {
	w.lifecycleMu.Lock()
	defer w.lifecycleMu.Unlock()
	w.stopLocked()
	w.mu.Lock()
	w.seen = make(map[string]struct{})
	w.recent = nil
	w.mu.Unlock()
	w.parseCacheMu.Lock()
	w.parseCache = make(map[string]cachedParse)
	w.parseCacheMu.Unlock()
	w.playCacheMu.Lock()
	w.playCache = make(map[string]playCacheEntry)
	w.playCacheLoaded = false
	w.playCacheMu.Unlock()
}

func (w *Watcher) watch(run *watchRun) {
	defer close(run.done)
	defer run.cancel()
	defer func() {
		if run.fs != nil {
			_ = run.fs.Close()
		}
		w.mu.Lock()
		w.running = false
		w.mu.Unlock()
	}()
	if run.cfg.ParseExistingOnStart {
		_ = w.scanOnceContext(run.ctx, true)
	}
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
	timer := time.NewTimer(time.Hour)
	if !timer.Stop() {
		<-timer.C
	}
	defer timer.Stop()
	var ready <-chan time.Time
	arm := func() {
		if !timer.Stop() {
			select {
			case <-timer.C:
			default:
			}
		}
		ready = nil
		var next time.Time
		for _, deadline := range pending {
			if next.IsZero() || deadline.Before(next) {
				next = deadline
			}
		}
		if !next.IsZero() {
			timer.Reset(time.Until(next))
			ready = timer.C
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
			w.mu.RLock()
			_, known := w.seen[event.Name]
			w.mu.RUnlock()
			if !known {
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
	if ctx.Err() != nil {
		return
	}
	w.mu.RLock()
	_, known := w.seen[fullPath]
	w.mu.RUnlock()
	if known {
		return
	}
	rec, err := w.parseFile(fullPath)
	if err != nil {
		w.errorf("parse error for %s: %v", fullPath, err)
		return
	}
	if w.applyParsedContext(ctx, rec) {
		w.cachePut(fullPath, rec)
	}
}

func (w *Watcher) applyParsedContext(ctx context.Context, rec models.ScenarioRecord) bool {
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

func (w *Watcher) config() models.WatcherConfig {
	w.mu.RLock()
	defer w.mu.RUnlock()
	return w.cfg
}

// --- helpers ---

// fileRec pairs a stats file path with its play timestamp, used to sort a scan
// batch by play date (not filename) before applying the parse limit.
type fileRec struct {
	path string
	t    time.Time
}

// scanOnce lists directory and emits events for newly discovered files.
func (w *Watcher) scanOnceContext(ctx context.Context, includeAll bool) error {
	if ctx.Err() != nil {
		return ctx.Err()
	}
	cfg := w.config()
	entries, err := os.ReadDir(cfg.Path)
	if err != nil {
		return err
	}
	// Build list with parsed timestamps so we can sort by date, not filename
	var files []fileRec
	for _, e := range entries {
		if e.IsDir() {
			continue
		}
		name := e.Name()
		if !isKovaaksStatsFile(name) {
			continue
		}
		full := filepath.Join(cfg.Path, name)

		// Optimization: If we're not forcing a re-scan, skip files we've already processed.
		// This avoids expensive regex parsing on thousands of files every poll interval.
		if !includeAll {
			w.mu.RLock()
			_, known := w.seen[full]
			w.mu.RUnlock()
			if known {
				continue
			}
		}

		info, err := parser.ParseFilename(name)
		if err != nil {
			continue
		}
		files = append(files, fileRec{path: full, t: info.DatePlayed})
	}
	// Sort by time ascending (oldest first)
	sort.Slice(files, func(i, j int) bool { return files[i].t.Before(files[j].t) })
	// If includeAll with a limit, restrict to last N files
	if includeAll && cfg.ParseExistingLimit > 0 && len(files) > cfg.ParseExistingLimit {
		// mark older files as seen so we don't parse them later
		older := files[:len(files)-cfg.ParseExistingLimit]
		w.mu.Lock()
		for _, fr := range older {
			w.seen[fr.path] = struct{}{}
		}
		w.mu.Unlock()
		// keep only the last N files for parsing now
		files = files[len(files)-cfg.ParseExistingLimit:]
	}

	// Startup/full scan: parse the batch concurrently (cache-hits skip the parse)
	// and apply results in the original sorted order. Only this path is
	// parallelized; the live fsnotify path stays one-at-a-time.
	if includeAll {
		w.scanBatchContext(ctx, pathsOf(files))
		return nil
	}

	// Incremental poll: surface newly discovered files one at a time.
	for _, fr := range files {
		full := fr.path
		w.mu.RLock()
		_, known := w.seen[full]
		w.mu.RUnlock()
		if known {
			continue
		}
		w.processNewFileContext(ctx, full)
	}
	return nil
}

// pathsOf projects the sorted file list to its paths, preserving order.
func pathsOf(files []fileRec) []string {
	paths := make([]string, len(files))
	for i, fr := range files {
		paths[i] = fr.path
	}
	return paths
}

// parseJob names a single file to parse and the slot its result belongs in, so
// concurrent workers can write results back in the original sorted order.
type parseJob struct {
	idx  int
	path string
}

// scanBatch parses a sorted batch of stats files concurrently and applies the
// results in order. Files whose modtime matches a fresh play-cache entry are
// reconstructed without parsing; the rest are parsed by a bounded worker pool.
// State application (recent/seen/emit) stays sequential and in sorted order, so
// observable behavior matches the old one-at-a-time scan — only faster.
func (w *Watcher) scanBatchContext(ctx context.Context, paths []string) {
	w.ensurePlayCacheLoaded()

	n := len(paths)
	if n == 0 {
		return
	}

	recs := make([]*models.ScenarioRecord, n)
	modTimes := make([]int64, n)
	var jobs []parseJob

	// Partition into cache hits (reconstruct, no parse) and misses (parse pool).
	for i, path := range paths {
		if fi, err := os.Stat(path); err == nil {
			modTimes[i] = fi.ModTime().UnixNano()
		}
		if rec, ok := w.playCacheHit(path, modTimes[i]); ok {
			recs[i] = &rec
			continue
		}
		jobs = append(jobs, parseJob{idx: i, path: path})
	}

	w.parseInParallelContext(ctx, jobs, recs)

	// Apply sequentially in sorted order and rebuild the cache from exactly the
	// set this scan processed (which prunes it to the same newest-N bound).
	entries := make([]playCacheEntry, 0, n)
	for i := range paths {
		rec := recs[i]
		if rec == nil {
			continue // parse failed or file vanished; it will be retried next scan
		}
		if w.applyParsedContext(ctx, *rec) {
			entries = append(entries, recordToEntry(*rec, modTimes[i]))
		}
	}

	if ctx.Err() == nil {
		w.replacePlayCache(entries)
	}
}

// parseInParallel runs parseFile for each job on a bounded worker pool, writing
// each result into a distinct reserved slot without additional locking.
func (w *Watcher) parseInParallel(jobs []parseJob, out []*models.ScenarioRecord) {
	w.parseInParallelContext(context.Background(), jobs, out)
}

func (w *Watcher) parseInParallelContext(ctx context.Context, jobs []parseJob, out []*models.ScenarioRecord) {
	if len(jobs) == 0 {
		return
	}

	workers := goruntime.NumCPU()
	if workers > maxScanWorkers {
		workers = maxScanWorkers
	}
	if workers > len(jobs) {
		workers = len(jobs)
	}
	if workers < 1 {
		workers = 1
	}

	ch := make(chan parseJob)
	var wg sync.WaitGroup
	for i := 0; i < workers; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for j := range ch {
				if ctx.Err() != nil {
					return
				}
				rec, err := w.parseFile(j.path)
				if err != nil {
					w.errorf("parse error for %s: %v", j.path, err)
					continue
				}
				out[j.idx] = &rec
			}
		}()
	}
sendJobs:
	for _, j := range jobs {
		select {
		case <-ctx.Done():
			break sendJobs
		case ch <- j:
		}
	}
	close(ch)
	wg.Wait()
}

// playCacheHit returns a reconstructed record when the cache holds a fresh entry
// (matching modtime) for path.
func (w *Watcher) playCacheHit(path string, modNanos int64) (models.ScenarioRecord, bool) {
	w.playCacheMu.Lock()
	entry, ok := w.playCache[path]
	w.playCacheMu.Unlock()
	if !ok || !entryFresh(entry, modNanos) {
		return models.ScenarioRecord{}, false
	}

	rec := models.ScenarioRecord{
		FilePath: entry.FilePath,
		FileName: entry.FileName,
		Stats:    cloneStats(entry.Stats),
		Events:   nil,
	}
	return rec, true
}

// ensurePlayCacheLoaded lazily loads plays.json once. On any problem (missing,
// unreadable, malformed JSON, or schema-version mismatch) it treats the cache as
// empty, deletes the file, and lets the scan re-parse from raw files. That is the
// entire invalidation story — there is deliberately no repair logic.
func (w *Watcher) ensurePlayCacheLoaded() {
	w.playCacheMu.Lock()
	defer w.playCacheMu.Unlock()
	if w.playCacheLoaded {
		return
	}
	w.playCacheLoaded = true
	w.playCache = make(map[string]playCacheEntry)

	if w.cacheSvc == nil || !w.cacheSvc.Exists(playCacheFileName) {
		return
	}

	var pf playCacheFile
	if err := w.cacheSvc.Load(playCacheFileName, &pf); err != nil {
		w.discardPlayCacheFileLocked("unreadable or malformed: %v", err)
		return
	}
	m, ok := mapFromFile(pf)
	if !ok {
		w.discardPlayCacheFileLocked("schema version mismatch (have %d, want %d)", pf.SchemaVersion, playCacheSchemaVersion)
		return
	}
	w.playCache = m
}

// discardPlayCacheFileLocked logs why the cache is being dropped and deletes it.
// Must be called with playCacheMu held.
func (w *Watcher) discardPlayCacheFileLocked(reason string, args ...any) {
	w.warnf("play cache discarded ("+reason+"); re-parsing from raw files", args...)
	if w.cacheSvc != nil {
		if err := w.cacheSvc.Delete(playCacheFileName); err != nil {
			w.warnf("failed to delete stale play cache: %v", err)
		}
	}
}

// replacePlayCache swaps the in-memory cache for exactly the entries a full scan
// produced, then flushes to disk. Because the scan already selected the newest-N
// files, this prunes the persisted cache to the same bound.
func (w *Watcher) replacePlayCache(entries []playCacheEntry) {
	w.playCacheMu.Lock()
	m := make(map[string]playCacheEntry, len(entries))
	for _, e := range entries {
		m[e.FilePath] = e
	}
	w.playCache = m
	w.playCacheLoaded = true
	w.playCacheMu.Unlock()
	w.flushPlayCache()
}

// cachePut upserts a single freshly-parsed record (live path) and flushes. It
// keeps the cache bounded to the same newest-N set the startup scan uses.
func (w *Watcher) cachePut(fullPath string, rec models.ScenarioRecord) {
	if w.cacheSvc == nil {
		return
	}
	w.ensurePlayCacheLoaded()

	var modNanos int64
	if fi, err := os.Stat(fullPath); err == nil {
		modNanos = fi.ModTime().UnixNano()
	}

	w.playCacheMu.Lock()
	if w.playCache == nil {
		w.playCache = make(map[string]playCacheEntry)
	}
	w.playCache[fullPath] = recordToEntry(rec, modNanos)
	w.playCacheMu.Unlock()

	w.flushPlayCache()
}

// flushPlayCache writes the whole cache to plays.json (a full rewrite — the file
// is small). It also prunes the in-memory map to the persisted newest-N set so
// memory stays bounded across a long session of live adds.
func (w *Watcher) flushPlayCache() {
	if w.cacheSvc == nil {
		return
	}
	w.playCacheMu.Lock()
	defer w.playCacheMu.Unlock()
	entries := boundedEntries(w.playCache, w.config().ParseExistingLimit)
	m := make(map[string]playCacheEntry, len(entries))
	for _, e := range entries {
		m[e.FilePath] = e
	}
	w.playCache = m

	if err := w.cacheSvc.Save(playCacheFileName, playCacheFile{
		SchemaVersion: playCacheSchemaVersion,
		Entries:       entries,
	}); err != nil {
		w.warnf("failed to write play cache: %v", err)
	}
}

// augmentStats derives and normalizes additional fields on a parsed stats map
// (Accuracy, Real Avg TTK, cm/360, Date Played, Duration) using the filename
// info and per-kill events. It mutates stats in place. Both parseFile and
// GetScenarioHistory rely on this so derived values stay identical.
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

func parseFile(fullPath string) (models.ScenarioRecord, error) {
	info, err := parser.ParseFilename(filepath.Base(fullPath))
	if err != nil {
		return models.ScenarioRecord{}, err
	}
	events, stats, err := parser.ParseStatsFile(fullPath)
	if err != nil {
		return models.ScenarioRecord{}, err
	}

	augmentStats(info, stats, events)

	rec := models.ScenarioRecord{
		FilePath: fullPath,
		FileName: filepath.Base(fullPath),
		Stats:    stats,
		Events:   events,
	}
	return rec, nil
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
	cfg := w.config()
	entries, err := os.ReadDir(cfg.Path)
	if err != nil {
		return nil
	}
	counts := make(map[string]int)
	for _, e := range entries {
		if e.IsDir() {
			continue
		}
		info, err := parser.ParseFilename(e.Name())
		if err != nil {
			continue
		}
		counts[info.ScenarioName]++
	}
	return counts
}

// scenarioFile is a stats file identified by its filename alone.
type scenarioFile struct {
	path string
	info parser.FilenameInfo
}

// matchingScenarioFiles discovers only filenames; callers apply their limit
// before opening CSV data. Equal play timestamps have a deterministic path tie.
func matchingScenarioFiles(dir, scenarioName string) ([]scenarioFile, error) {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil, err
	}
	var files []scenarioFile
	for _, entry := range entries {
		if entry.IsDir() {
			continue
		}
		info, err := parser.ParseFilename(entry.Name())
		if err == nil {
			files = append(files, scenarioFile{path: filepath.Join(dir, entry.Name()), info: info})
		}
	}
	matches := filesForScenario(files, scenarioName)
	sort.Slice(matches, func(i, j int) bool {
		if matches[i].info.DatePlayed.Equal(matches[j].info.DatePlayed) {
			return matches[i].path < matches[j].path
		}
		return matches[i].info.DatePlayed.After(matches[j].info.DatePlayed)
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
	scores := make([]models.ScenarioScore, 0, len(matches))
	for _, match := range matches {
		fi, err := os.Stat(match.path)
		if err != nil {
			continue
		}
		stats, err := w.parseCached(match.path, fi.ModTime(), match.info)
		if err != nil {
			continue
		}
		scores = append(scores, models.ScenarioScore{Score: util.ToFloat(stats["Score"]), DatePlayed: match.info.DatePlayed.Format(time.RFC3339)})
	}
	return scores
}

// parseCached returns the augmented stats for a file, using the parse cache keyed
// by full path and the file's modification time. On a modtime miss it parses the
// file, runs augmentStats (discarding the events afterward — they are only an
// input), and stores the augmented map. It always returns a shallow copy so the
// caller (and the IPC layer) can never mutate the cached instance.
func (w *Watcher) parseCached(fullPath string, modTime time.Time, info parser.FilenameInfo) (map[string]any, error) {
	w.parseCacheMu.Lock()
	if c, ok := w.parseCache[fullPath]; ok && c.modTime.Equal(modTime) {
		out := cloneStats(c.stats)
		w.parseCacheMu.Unlock()
		return out, nil
	}
	w.parseCacheMu.Unlock()

	events, stats, err := parser.ParseStatsFile(fullPath)
	if err != nil {
		return nil, err
	}
	augmentStats(info, stats, events)

	w.parseCacheMu.Lock()
	w.parseCache[fullPath] = cachedParse{modTime: modTime, stats: stats}
	w.parseCacheMu.Unlock()
	return cloneStats(stats), nil
}

// cloneStats returns a shallow copy of a stats map. Values are primitives
// (numbers/strings) so a shallow copy fully isolates the caller from the cache.
func cloneStats(stats map[string]any) map[string]any {
	out := make(map[string]any, len(stats))
	for k, v := range stats {
		out[k] = v
	}
	return out
}

// GetScenarioHistory returns the full play history for a specific scenario by
// scanning the stats directory for matching filenames, sorting newest-first, and
// parsing each match. Unlike GetRecent it is not bounded by ParseExistingLimit,
// so play counts agree with GetPlayCounts. Records omit Events (to keep the IPC
// payload small) but populate the derived stats identically to parseFile.
func (w *Watcher) GetScenarioHistory(scenarioName string) []models.ScenarioRecord {
	matches, err := matchingScenarioFiles(w.config().Path, scenarioName)
	if err != nil {
		return nil
	}

	records := make([]models.ScenarioRecord, 0, len(matches))
	for _, m := range matches {
		fi, err := os.Stat(m.path)
		if err != nil {
			continue
		}
		stats, err := w.parseCached(m.path, fi.ModTime(), m.info)
		if err != nil {
			// Skip files that fail to parse (e.g., mid-write), same as GetLastScores.
			continue
		}

		rec := models.ScenarioRecord{
			FilePath: m.path,
			FileName: filepath.Base(m.path),
			Stats:    stats,
			Events:   nil, // keep IPC payload small
		}
		records = append(records, rec)
	}
	return records
}

func cloneRecord(rec models.ScenarioRecord) models.ScenarioRecord {
	rec.Stats = cloneStats(rec.Stats)
	rec.Events = slices.Clone(rec.Events)
	for i := range rec.Events {
		rec.Events[i] = slices.Clone(rec.Events[i])
	}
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

// IsRunning indicates if the watcher loop is active.
func (w *Watcher) IsRunning() bool {
	w.mu.RLock()
	defer w.mu.RUnlock()
	return w.running
}

// UpdateConfig safely updates the watcher configuration while stopped.
func (w *Watcher) UpdateConfig(cfg models.WatcherConfig) error {
	w.lifecycleMu.Lock()
	defer w.lifecycleMu.Unlock()
	w.mu.Lock()
	defer w.mu.Unlock()
	if w.running {
		return errors.New("cannot update config while running")
	}
	w.cfg = cfg
	return nil
}

// isKovaaksStatsFile reports whether a filename looks like a Kovaak's exported stats csv.
func isKovaaksStatsFile(name string) bool {
	lower := strings.ToLower(name)
	return strings.HasSuffix(lower, " stats.csv")
}
