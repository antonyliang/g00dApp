import type { Benchmark, BenchmarkDifficulty } from '../../types/ipc'

/** A benchmark's catalog id, which saved favorites and the `?b=` URL parameter use. */
export function benchmarkKey({ abbreviation, benchmarkName }: Pick<Benchmark, 'abbreviation' | 'benchmarkName'>): string {
  return `${abbreviation}-${benchmarkName}`
}

export function resolveDifficulty(benchmark: Benchmark | null, index: number): BenchmarkDifficulty | null {
  const choices = benchmark?.difficulties ?? []
  if (!choices.length) return null
  const safeIndex = Number.isFinite(index) ? Math.trunc(index) : 0
  return choices[Math.max(0, Math.min(choices.length - 1, safeIndex))] ?? null
}
