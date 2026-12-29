import { describe, expect, it } from 'vitest'
import { regularRank } from './regularRank'
import type { RankInput } from './rankInput'

// Synthetic score thresholds of 100, 110, 120, ... independent of the energy scale.
function benchmark(kind: string, scores: number[][], difficulty = 'All', rankCount = 4): RankInput {
  const thresholds = Array.from({ length: rankCount }, (_, i) => 100 + i * 10)
  return {
    kind, difficulty, rankCount, difficulties: [],
    groups: scores.map((values, i) => ({
      category: 'Tracking', name: String(i),
      scenarios: values.map((score, j) => ({
        name: i + '-' + j, score, thresholds, rank: thresholds.filter(t => score >= t).length,
      })),
    })),
  }
}

describe('Lemon Static S2', () => {
  const difficulties = [{ name: 'Intermediate', rankCount: 7 }, { name: 'Advanced', rankCount: 8 }]
  it('takes the best energy per subcategory and requires all five on Intermediate', () => {
    const scores = [[110, 0, 0], [0, 120, 0], [130, 0, 0], [120, 0, 0]]
    // 200, 300, 400, 300, 400 have harmonic mean 300.
    for (const [last, expected] of [[0, 0], [129.99, 2], [130, 3]]) {
      const input = benchmark('generic-energy', [...scores, [0, last]], 'Intermediate', 7)
      expect(regularRank({ ...input, difficulties })).toBe(expected)
    }
  })

  it('starts Advanced at 800 and caps each group at 1600', () => {
    const scores = [[90], [120], [100], [100], [100], [100], [100]]
    expect(regularRank({ ...benchmark('generic-energy', scores, 'Advanced', 8), difficulties })).toBe(1)
    expect(regularRank({ ...benchmark('generic-energy', [[100], [900]], 'Advanced', 8), difficulties })).toBe(3)
  })
})

describe('Voltaic S5', () => {
  it('uses nine best scores, giving below-threshold credit on Intermediate', () => {
    const scores = [[90, 0], ...Array(7).fill([100, 0])]
    for (const [last, expected] of [[110, 0], [120, 1]]) {
      const input = benchmark('vt-energy', [...scores, [0, last]], 'Intermediate')
      expect(regularRank(input)).toBe(expected)
    }
  })

  it('excludes Strafe, credits low Novice scores, and caps Advanced at 1200', () => {
    const novice = benchmark('vt-energy', [[81], [110]], 'Novice')
    expect(regularRank({ ...novice, groups: [...novice.groups, { category: 'Extra', name: 'Strafe', scenarios: [] }] })).toBe(1)
    // Uncapped, 1120 and 1300 would average above 1200.
    expect(regularRank(benchmark('vt-energy', [[122], [150]], 'Advanced'))).toBe(3)
  })

  it('distinguishes the S4 and S5 Elite ladders', () => {
    const input = benchmark('vt-energy', [[100], [122.3]], 'Elite (Unofficial)', 6)
    expect(regularRank({ ...input, rankNames: ['Grandmaster'] })).toBe(1)
    expect(regularRank({ ...input, rankNames: ['Nova'] })).toBe(2)
  })
})

// internal/benchmarks/rankcalc shows energies of 500 and 215 for these scores.
it('counts Voltaic scores past the last rank', () => {
  const groups = [500, 215].map((score, i) => {
    const thresholds = [100, 200, 300, 400]
    return { category: 'Aim', name: String(i), scenarios: [{ name: '', score, thresholds, rank: thresholds.filter(t => score >= t).length }] }
  })
  expect(regularRank({ ...benchmark('vt-energy', [], 'Novice'), groups })).toBe(3)
})

it('repeats EVXL’s rounding error at whole energies', () => {
  // 113 is worth 229, not 230. With 432 that averages just below 300.
  expect(regularRank(benchmark('generic-energy', [[113], [133.25]]))).toBe(2)
  expect(regularRank(benchmark('generic-energy', [[113.1], [133.25]]))).toBe(3)
})

describe('alternative energy scales', () => {
  it('allows uncapped overperformance, or averages all scenarios in the alt variant', () => {
    expect(regularRank(benchmark('generic-energy', [[110], [200]]))).toBe(2)
    expect(regularRank(benchmark('generic-energy-uncapped', [[110], [200]]))).toBe(3)
    expect(regularRank(benchmark('generic-energy-alt', [[0, 150]]))).toBe(2)
  })

  it.each(['mh', 'avasive'])('%s requires a score in every scenario', kind => {
    expect(regularRank(benchmark(kind, [[0, 140]]))).toBe(0)
    expect(regularRank(benchmark(kind, [[110, 140]]))).toBe(2)
  })

  it.each(['mh-precise', 'mh-reactive', 'mh-tracking', 'Avasive-S2'])('%s uses two winners per group', kind => {
    expect(regularRank(benchmark(kind, [[100, 0, 0]]))).toBe(0)
    expect(regularRank(benchmark(kind, [[130, 110, 0]]))).toBe(3)
  })

  it('uses a larger final snakbox interval and includes all Micro scores', () => {
    expect(regularRank(benchmark('snakbox', [[150, 160]], 'Medium', 7))).toBe(6)
    expect(regularRank(benchmark('m0narcS-Micro', [[130, 110, 0]]))).toBe(2)
  })

  it('stops at the highest named rank on the shortened Underaim ladder', () => {
    expect(regularRank(benchmark('ca-s1', [[155], [155]], 'Hard', 5))).toBe(5)
  })

  it.each(['ca-s1', 'sa-s2', 'val-energy', 'mira'])('%s counts a single winner per group', kind => {
    expect(regularRank(benchmark(kind, [[0, 120]]))).toBe(3)
  })
})
