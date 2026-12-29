package models

// BulkBenchmarkProgress preserves successful results alongside per-benchmark failures.
type BulkBenchmarkProgress struct {
	Progresses map[int]BenchmarkProgress `json:"progresses"`
	Failures   map[int]string            `json:"failures"`
}
