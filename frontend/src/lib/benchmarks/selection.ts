import type { Benchmark, BenchmarkDifficulty } from '../../types/ipc'

export function resolveDifficulty(benchmark: Benchmark | null, index: number): BenchmarkDifficulty | null {
  const choices = benchmark?.difficulties ?? []
  if (!choices.length) return null
  const safeIndex = Number.isFinite(index) ? Math.trunc(index) : 0
  return choices[Math.max(0, Math.min(choices.length - 1, safeIndex))] ?? null
}
