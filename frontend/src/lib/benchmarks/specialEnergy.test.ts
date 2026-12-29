import { describe, expect, it } from 'vitest'
import type { RankInput } from './rankInput'
import { regularRank } from './regularRank'

function benchmark(kind: string, difficulty: string, scores: number[][]): RankInput {
  const difficulties = kind === 'ra-s5'
    ? [{ name: 'Entry', rankCount: 4 }, { name: 'Intermediate', rankCount: 5 }]
    : [{ name: 'Easy', rankCount: 5 }, { name: 'Hard', rankCount: 5 }, { name: 'Fundamentals', rankCount: 8 }]
  const rankCount = difficulties.find(d => d.name === difficulty)?.rankCount ?? 5
  const thresholds = Array.from({ length: rankCount }, (_, i) => 100 * (i + 1))
  return {
    kind, difficulty, difficulties, rankCount,
    groups: scores.map((row, i) => ({
      category: 'Tracking', name: i ? 'Reactive' : 'Precise',
      scenarios: row.map((score, j) => ({
        name: String(j), score, thresholds, rank: thresholds.filter(t => score >= t).length,
      })),
    })),
  }
}

describe('Jade Palace energy', () => {
  it('uses the top half per group and a harmonic mean across groups', () => {
    const scores = [[0, 500, 0, 500, 0, 500], [0, 100]]
    expect(regularRank(benchmark('jade-palace', 'Easy', scores))).toBe(1)
    expect(regularRank(benchmark('jade-palace', 'Hard', scores))).toBe(2)
  })

  it('includes missing scenarios among the top three in Fundamentals', () => {
    expect(regularRank(benchmark('jade-palace', 'Fundamentals', [[800, 0]]))).toBe(0)
    expect(regularRank(benchmark('jade-palace', 'Fundamentals', [[800, 100, 100]]))).toBe(3)
  })

  it('truncates scenario energies before averaging and caps bonus energy at one band', () => {
    expect(regularRank(benchmark('jade-palace', 'Easy', [[199.9, 200.1, 0, 0]]))).toBe(1)
    expect(regularRank(benchmark('jade-palace', 'Easy', [[1000, 0, 0, 0]]))).toBe(3)
  })

  it.each([
    ['generic-energy-best-half', 'Easy', 5],
    ['generic-energy-top-5', 'Easy', 2],
    ['Good-Energy', 'Normal', 3],
    ['grit-energy', 'Easy', 3],
    ['envision-static', 'Hard', 5],
  ])('uses the group size and difficulty rules for %s', (kind, difficulty, expected) => {
    expect(regularRank(benchmark(kind, difficulty, [[500, 500, 0, 0, 0]]))).toBe(expected)
  })

  it('caps final Realm groups after averaging, but lets Normal Good use all bonus energy', () => {
    expect(regularRank(benchmark('realm-energy', 'Fundamentals', [[5000, 0, 0], [100]]))).toBe(3)
    expect(regularRank(benchmark('Good-Energy', 'Normal', [[1200, 0, 0]]))).toBe(4)
  })
})

describe('Revosect S5 energy', () => {
  it('uses the best two scores for ordinary groups and the best of each pair for Reactive', () => {
    expect(regularRank(benchmark('ra-s5', 'Entry', [[400, 400, 0, 0]]))).toBe(4)
    expect(regularRank(benchmark('ra-s5', 'Entry', [[400, 400, 0, 0], [400, 400, 0, 0]]))).toBe(2)
    expect(regularRank(benchmark('ra-s5', 'Entry', [[400, 400, 0, 0], [400, 0, 400, 0]]))).toBe(4)
  })

  it('rounds interpolated energy and requires every group to contribute', () => {
    expect(regularRank(benchmark('ra-s5', 'Entry', [[199.6, 199.6]]))).toBe(2)
    expect(regularRank(benchmark('ra-s5', 'Entry', [[400, 400], [0, 0, 0, 0]]))).toBe(0)
  })

  it('discounts Reactive scores below the Intermediate baseline of 830', () => {
    const input = benchmark('ra-s5', 'Intermediate', [[500, 500], [830, 0, 830, 0]])
    input.groups[1].scenarios = input.groups[1].scenarios.map(s => ({
      ...s, rank: 0, thresholds: [900, 950, 1000, 1050, 1100],
    }))
    expect(regularRank(input)).toBe(0)
  })
})
