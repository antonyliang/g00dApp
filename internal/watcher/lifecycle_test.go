package watcher

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"reflect"
	"sync"
	"testing"
	"time"

	"g00dApp/internal/cache"
	"g00dApp/internal/effects"
	"g00dApp/internal/models"
)

func lifecycleWatcher(t *testing.T, cfg models.WatcherConfig) *Watcher {
	t.Helper()
	w := New(context.Background(), effects.Discard(), cfg, nil)
	t.Cleanup(func() { w.Stop() })
	return w
}

func writeLifecycleStats(t *testing.T, dir, name, score string) string {
	t.Helper()
	path := filepath.Join(dir, name+" - Challenge - 2025.09.09-16.57.00 Stats.csv")
	if err := os.WriteFile(path, []byte("Score:,"+score+"\nScenario:,"+name+"\nChallenge Start:,16:56:00\n"), 0600); err != nil {
		t.Fatal(err)
	}
	return path
}

func TestRapidStartStopJoinsEveryRun(t *testing.T) {
	w := lifecycleWatcher(t, models.WatcherConfig{Path: t.TempDir(), FallbackPollInterval: time.Hour})
	for i := 0; i < 30; i++ {
		if err := w.Start(); err != nil {
			t.Fatal(err)
		}
		run := w.run
		if err := w.Stop(); err != nil {
			t.Fatal(err)
		}
		select {
		case <-run.done:
		default:
			t.Fatal("Stop returned before loop completion")
		}
		if w.IsRunning() || w.run != nil {
			t.Fatal("stopped run remains active")
		}
	}
}

func TestStopJoinsInFlightStartupAndPreventsObsoleteApplication(t *testing.T) {
	oldDir, newDir := t.TempDir(), t.TempDir()
	writeLifecycleStats(t, oldDir, "Old", "1")
	newPath := writeLifecycleStats(t, newDir, "New", "2")
	w := lifecycleWatcher(t, models.WatcherConfig{Path: oldDir, ParseExistingOnStart: true, FallbackPollInterval: time.Hour})
	entered, release := blockParsing(t, w)
	parsed := make(chan string, 4)
	w.SetOnScenarioParsed(func(rec models.ScenarioRecord) { parsed <- rec.FilePath })
	startDone := make(chan struct{})
	go func() { w.Start(); close(startDone) }()
	select {
	case <-entered:
	case <-time.After(time.Second):
		t.Fatal("startup parse not entered")
	}
	w.mu.RLock()
	run := w.run
	w.mu.RUnlock()
	stopped := make(chan struct{})
	go func() { w.Stop(); close(stopped) }()
	<-run.ctx.Done()
	select {
	case <-stopped:
		t.Fatal("Stop did not join in-flight parse")
	default:
	}
	updated := make(chan error, 1)
	go func() {
		updated <- w.UpdateConfig(models.WatcherConfig{Path: newDir, ParseExistingOnStart: true, FallbackPollInterval: time.Hour})
	}()
	release()
	select {
	case <-stopped:
	case <-time.After(time.Second):
		t.Fatal("Stop failed to finish")
	}
	<-startDone
	if err := <-updated; err != nil {
		t.Fatal(err)
	}
	if len(w.GetRecent(0)) != 0 {
		t.Fatal("cancelled parse applied old record")
	}
	select {
	case old := <-parsed:
		t.Fatalf("cancelled parse emitted %s", old)
	default:
	}
	w.Clear()
	w.Start()
	select {
	case got := <-parsed:
		if got != newPath {
			t.Fatal(got)
		}
	case <-time.After(time.Second):
		t.Fatal("new run did not parse")
	}
	w.Stop()
	if got := w.GetRecent(0); len(got) != 1 || got[0].FilePath != newPath {
		t.Fatalf("new snapshot=%+v", got)
	}
}

func TestConcurrentStartsShareTheInitialScan(t *testing.T) {
	dir := t.TempDir()
	writeLifecycleStats(t, dir, "Startup", "1")
	w := lifecycleWatcher(t, models.WatcherConfig{Path: dir, ParseExistingOnStart: true, FallbackPollInterval: time.Hour})
	entered, release := blockParsing(t, w)
	firstDone, secondDone := make(chan struct{}), make(chan struct{})
	go func() { w.Start(); close(firstDone) }()
	select {
	case <-entered:
	case <-time.After(time.Second):
		t.Fatal("startup parse not entered")
	}
	w.mu.RLock()
	initial := w.run
	w.mu.RUnlock()
	go func() { w.Start(); close(secondDone) }()
	select {
	case <-firstDone:
		t.Fatal("initial Start returned before scan")
	default:
	}
	select {
	case <-secondDone:
		t.Fatal("concurrent Start returned before scan")
	default:
	}
	release()
	<-firstDone
	<-secondDone
	w.mu.RLock()
	shared := w.run == initial
	w.mu.RUnlock()
	if !shared || len(w.GetRecent(0)) != 1 {
		t.Fatal("concurrent starts did not share initialization")
	}
}

func TestStopDiscardsPendingDebounceAndOldResources(t *testing.T) {
	dir := t.TempDir()
	w := lifecycleWatcher(t, models.WatcherConfig{Path: dir, DebounceDelay: time.Hour, FallbackPollInterval: time.Hour})
	w.Start()
	old := w.run
	writeLifecycleStats(t, dir, "Pending", "1")
	w.Stop()
	w.Clear()
	w.UpdateConfig(models.WatcherConfig{Path: t.TempDir(), FallbackPollInterval: time.Hour})
	w.Start()
	next := w.run
	if next == old || next.fs == old.fs {
		t.Fatal("run resources reused")
	}
	select {
	case <-old.done:
	default:
		t.Fatal("old cleanup still pending")
	}
	if len(w.GetRecent(0)) != 0 {
		t.Fatal("pending old record survived clear")
	}
	if next.fs != nil {
		if err := next.fs.Add(t.TempDir()); err != nil {
			t.Fatalf("old cleanup closed new watcher: %v", err)
		}
	}
}

func TestCloneRecordAndRecentSnapshotsAreIsolated(t *testing.T) {
	input := models.ScenarioRecord{FilePath: "play", Stats: map[string]any{"Score": 1}, Events: [][]string{{"1", "time"}}}
	copy := cloneRecord(input)
	copy.Stats["Score"] = 2
	copy.Events[0][0] = "changed"
	if input.Stats["Score"] != 1 || input.Events[0][0] != "1" {
		t.Fatal("clone shares input")
	}
	w := lifecycleWatcher(t, models.WatcherConfig{})
	if !w.applyParsedContext(context.Background(), input) {
		t.Fatal("record not applied")
	}
	input.Stats["Score"] = 3
	got := w.GetRecent(1)
	got[0].Stats["Score"] = 4
	got[0].Events[0][0] = "outside"
	if recent := w.GetRecent(1)[0]; recent.Stats["Score"] != 1 || recent.Events[0][0] != "1" {
		t.Fatal("recent ownership leaked")
	}
	if w.applyParsedContext(context.Background(), input) {
		t.Fatal("duplicate applied")
	}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if w.applyParsedContext(ctx, models.ScenarioRecord{FilePath: "cancelled"}) {
		t.Fatal("cancelled record applied")
	}
}

func TestConcurrentPlayCacheSnapshotsRetainEveryAddition(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	svc := cache.NewService()
	w := newCacheTestWatcher(t, svc, 0)
	var wg sync.WaitGroup
	for i := 0; i < 40; i++ {
		path := filepath.Join(w.config().Path, fmt.Sprintf("%d.csv", i))
		os.WriteFile(path, []byte("play"), 0600)
		wg.Add(1)
		go func(i int, path string) {
			defer wg.Done()
			w.cachePut(path, models.ScenarioRecord{FilePath: path, FileName: filepath.Base(path), Stats: map[string]any{"Score": i}})
		}(i, path)
	}
	wg.Wait()
	var file playCacheFile
	if err := svc.Load(playCacheFileName, &file); err != nil {
		t.Fatal(err)
	}
	if len(file.Entries) != 40 {
		t.Fatalf("persisted %d of 40 additions", len(file.Entries))
	}
}

func TestLastScoresNumericVariantsAndSharedCache(t *testing.T) {
	dir := t.TempDir()
	values := []string{"123", "12.5", "1e3", "missing"}
	for i, value := range values {
		path := filepath.Join(dir, fmt.Sprintf("Alpha - Challenge - 2025.09.09-16.57.%02d Stats.csv", i))
		os.WriteFile(path, []byte("Score:,"+value+"\nScenario:,Alpha\n"), 0600)
	}
	w := lifecycleWatcher(t, models.WatcherConfig{Path: dir})
	got := w.GetLastScores("Alpha", 0)
	var scores []float64
	for _, score := range got {
		scores = append(scores, score.Score)
	}
	if !reflect.DeepEqual(scores, []float64{0, 1000, 12.5, 123}) {
		t.Fatal(scores)
	}
	if len(w.GetLastScores("Alpha", 2)) != 2 || len(w.GetLastScores("Other", 10)) != 0 {
		t.Fatal("limit or identity mismatch")
	}
	history := w.GetScenarioHistory("Alpha")
	if len(history) != len(got) {
		t.Fatal("history mismatch")
	}
	for i := range got {
		if got[i].Score != utilScore(history[i].Stats["Score"]) {
			t.Fatal("history score mismatch")
		}
	}
	path := history[0].FilePath
	os.WriteFile(path, []byte("Score:,456\nScenario:,Alpha\n"), 0600)
	at := time.Now().Add(time.Hour)
	os.Chtimes(path, at, at)
	if got := w.GetLastScores("Alpha", 1); len(got) != 1 || got[0].Score != 456 {
		t.Fatalf("stale cache: %+v", got)
	}
}

func utilScore(value any) float64 {
	switch n := value.(type) {
	case int:
		return float64(n)
	case float64:
		return n
	}
	return 0
}

func blockParsing(t *testing.T, w *Watcher) (<-chan struct{}, func()) {
	t.Helper()
	entered, resume := make(chan struct{}), make(chan struct{})
	notify := sync.OnceFunc(func() { close(entered) })
	release := sync.OnceFunc(func() { close(resume) })
	t.Cleanup(release)
	w.parseFile = func(path string) (models.ScenarioRecord, error) {
		notify()
		<-resume
		return parseFile(path)
	}
	return entered, release
}
