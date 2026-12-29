package main

import (
	"errors"
	"testing"

	"g00dApp/internal/benchmarks"
	"g00dApp/internal/models"
)

func TestBulkProgressResponsePreservesPartialResultsAndErrors(t *testing.T) {
	progresses := map[int]models.BenchmarkProgress{1: {BenchmarkProgress: 50}}
	partial := &benchmarks.BulkProgressError{Failures: map[int]string{2: "offline"}}
	result, err := bulkProgressResponse(progresses, partial)
	if err != nil || result.Progresses[1].BenchmarkProgress != 50 || result.Failures[2] != "offline" || len(result.Failures) != 1 {
		t.Fatalf("partial result=%+v err=%v", result, err)
	}
	joined, err := bulkProgressResponse(progresses, errors.Join(partial, errors.New("disk full")))
	if err != nil || joined.Failures[0] == "" || joined.Failures[2] != "offline" {
		t.Fatalf("joined result=%+v err=%v", joined, err)
	}
	if len(partial.Failures) != 1 {
		t.Fatal("adapter changed its input error")
	}
	saved, err := bulkProgressResponse(progresses, errors.New("disk full"))
	if err != nil || saved.Progresses[1].BenchmarkProgress != 50 || saved.Failures[0] != "disk full" {
		t.Fatalf("successful results lost on persistence failure: %+v, %v", saved, err)
	}
	fatal := errors.New("catalog unavailable")
	if _, err := bulkProgressResponse(nil, fatal); !errors.Is(err, fatal) {
		t.Fatalf("lost error: %v", err)
	}
	empty, err := bulkProgressResponse(nil, nil)
	if err != nil || empty.Progresses == nil || empty.Failures == nil {
		t.Fatalf("nil JSON collections: %+v", empty)
	}
}
