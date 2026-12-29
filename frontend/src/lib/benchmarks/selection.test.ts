import { expect, it } from 'vitest'
import type { Benchmark } from '../../types/ipc'
import { resolveDifficulty } from './selection'
it('resolves a finite clamped difficulty without changing the benchmark', () => {
  const difficulties = [{ difficultyName: 'first', kovaaksBenchmarkId: 1, sharecode: '' }, { difficultyName: 'last', kovaaksBenchmarkId: 2, sharecode: '' }]
  const benchmark = { difficulties } as Benchmark
  expect(resolveDifficulty(null, 0)).toBeNull()
  expect(resolveDifficulty({ ...benchmark, difficulties: [] }, 0)).toBeNull()
  expect(resolveDifficulty(benchmark, -1)).toBe(difficulties[0])
  expect(resolveDifficulty(benchmark, Infinity)).toBe(difficulties[0])
  expect(resolveDifficulty(benchmark, 99)).toBe(difficulties[1])
  expect(resolveDifficulty(benchmark, 1.9)).toBe(difficulties[1])
  expect(benchmark.difficulties).toEqual(difficulties)
})
