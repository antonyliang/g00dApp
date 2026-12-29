package benchmarks

import (
	"errors"
	"fmt"
	"sort"
	"strings"
	"sync"

	"g00dApp/internal/models"
)

// BulkProgressError reports individual failures alongside the returned successes.
// Callers crossing an RPC boundary should expose Failures in their result payload.
type BulkProgressError struct{ Failures map[int]string }

func (e *BulkProgressError) Error() string {
	ids := make([]int, 0, len(e.Failures))
	for id := range e.Failures {
		ids = append(ids, id)
	}
	sort.Ints(ids)
	messages := make([]string, 0, len(ids))
	for _, id := range ids {
		messages = append(messages, fmt.Sprintf("%d: %s", id, e.Failures[id]))
	}
	return "benchmark progress failures: " + strings.Join(messages, "; ")
}

func benchmarkIDs(benchmarks []models.Benchmark) []int {
	set := make(map[int]struct{})
	for _, benchmark := range benchmarks {
		for _, difficulty := range benchmark.Difficulties {
			set[difficulty.KovaaksBenchmarkID] = struct{}{}
		}
	}
	ids := make([]int, 0, len(set))
	for id := range set {
		ids = append(ids, id)
	}
	sort.Ints(ids)
	return ids
}

func (s *Service) allProgresses(refresh bool) (map[int]models.BenchmarkProgress, error) {
	list, err := s.GetBenchmarks()
	if err != nil {
		return nil, err
	}
	ids := benchmarkIDs(list)
	valid := make(map[int]struct{}, len(ids))
	for _, id := range ids {
		valid[id] = struct{}{}
	}
	results := make(map[int]models.BenchmarkProgress, len(ids))
	missing := make([]int, 0, len(ids))
	s.mu.Lock()
	if len(s.progressCache) == 0 {
		_, _ = s.loadCacheLocked()
	}
	changed := false
	for id := range s.progressCache {
		if _, ok := valid[id]; !ok {
			delete(s.progressCache, id)
			changed = true
		}
	}
	for _, id := range ids {
		if progress, ok := s.progressCache[id]; ok && !refresh {
			results[id] = cloneProgress(progress)
		} else {
			missing = append(missing, id)
		}
	}
	s.mu.Unlock()
	type outcome struct {
		progress models.BenchmarkProgress
		err      error
	}
	fetched := make([]outcome, len(missing))
	semaphore := make(chan struct{}, 3)
	var workers sync.WaitGroup
	for i, id := range missing {
		workers.Add(1)
		go func() {
			defer workers.Done()
			semaphore <- struct{}{}
			defer func() { <-semaphore }()
			raw, fetchErr := s.GetPlayerProgressRaw(id)
			if fetchErr != nil {
				fetched[i].err = fetchErr
				return
			}
			fetched[i].progress, fetched[i].err = s.buildStructuredProgress(raw, id)
		}()
	}
	workers.Wait()
	failures := make(map[int]string)
	updated := make(map[int]models.BenchmarkProgress)
	s.mu.Lock()
	for i, id := range missing {
		item := fetched[i]
		if item.err != nil {
			failures[id] = item.err.Error()
			continue
		}
		progress := item.progress
		if previous, ok := s.progressCache[id]; ok {
			progress, _ = withHigherScores(progress, scenarioScores(previous))
		}
		s.progressCache[id] = progress
		updated[id] = progress
		results[id] = cloneProgress(progress)
		changed = true
	}
	var saveErr error
	if changed {
		s.rebuildScenarioIndexLocked()
		saveErr = s.saveCacheLocked()
	}
	callback := s.onProgressUpdated
	s.mu.Unlock()
	if callback != nil {
		for _, id := range missing {
			if progress, ok := updated[id]; ok {
				callback(id, cloneProgress(progress))
			}
		}
	}
	if len(failures) > 0 {
		partial := &BulkProgressError{Failures: failures}
		if saveErr != nil {
			return results, errors.Join(partial, saveErr)
		}
		return results, partial
	}
	return results, saveErr
}
