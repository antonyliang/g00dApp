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

// GetAllBenchmarkProgresses fills missing progress while retaining cached results. It
// returns what it has next to a BulkProgressError when some could not be fetched.
func (s *Service) GetAllBenchmarkProgresses() (map[int]models.BenchmarkProgress, error) {
	list, err := s.GetBenchmarks()
	if err != nil {
		return nil, err
	}
	ids := benchmarkIDs(list)
	valid := make(map[int]struct{}, len(ids))
	for _, id := range ids {
		valid[id] = struct{}{}
	}
	missing := make([]int, 0, len(ids))
	s.mu.Lock()
	s.ensureProgressLocked()
	changed := false
	for id := range s.progressCache {
		if _, ok := valid[id]; !ok {
			delete(s.progressCache, id)
			changed = true
		}
	}
	for _, id := range ids {
		if _, ok := s.progressCache[id]; !ok {
			missing = append(missing, id)
		}
	}
	s.mu.Unlock()
	type outcome struct {
		fetchedProgress
		err error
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
			fetched[i].fetchedProgress, fetched[i].err = s.fetchProgress(id)
		}()
	}
	workers.Wait()
	failures := make(map[int]string)
	s.mu.Lock()
	for i, id := range missing {
		err := fetched[i].err
		if err == nil {
			_, err = s.storeFetchedLocked(id, fetched[i].fetchedProgress)
		}
		if err != nil {
			failures[id] = err.Error()
			continue
		}
		changed = true
	}
	// Collected only now, so a Steam ID change meanwhile leaves no old scores in it.
	results := make(map[int]models.BenchmarkProgress, len(ids))
	for _, id := range ids {
		if progress, ok := s.progressCache[id]; ok {
			results[id] = cloneProgress(progress)
		}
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
			if _, failed := failures[id]; !failed {
				callback(id, cloneProgress(results[id]))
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
