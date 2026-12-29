import { describe, expect, it } from 'vitest'
import { floorTenth, type RankInput } from './rankInput'
import { benchmarkEnergy } from './regularRank'

/** Thresholds are 100, 200, 300, … so a first difficulty's energies equal its scores. */
function input(kind: string, scores: number[][], over: Partial<RankInput> = {}): RankInput {
  const rankCount = over.rankCount ?? 4
  const thresholds = Array.from({ length: rankCount }, (_, i) => 100 * (i + 1))
  return {
    kind, difficulty: 'Easy', rankCount, difficulties: [{ name: 'Easy', rankCount }],
    groups: scores.map((group, i) => ({
      category: 'Aim', name: String(i),
      scenarios: group.map((score, j) => ({ name: String(j), score, thresholds, rank: thresholds.filter(t => t <= score).length })),
    })),
    ...over,
  }
}
const totals = (data: RankInput) => benchmarkEnergy(data)?.groups.map(g => g.total)
const overall = (data: RankInput) => benchmarkEnergy(data)?.overall

describe('benchmarkEnergy', () => {
  it('reports the energy of each group, the overall energy and where ranks start', () => {
    expect(benchmarkEnergy(input('generic-energy', [[200, 0], [150, 400]]))).toEqual({
      rank: 2, overall: 266.6, levels: [100, 200, 300, 400], groups: [{ total: 200 }, { total: 400 }],
    })
  })

  it('rounds down, so an energy just short of a rank does not earn it', () => {
    // The harmonic mean of 297 and 303 is 299.97.
    expect(benchmarkEnergy(input('generic-energy', [[297], [303.5]]))).toMatchObject({ rank: 2, overall: 299.9 })
  })

  it('has no energy for formulas that count ranks, or without scenarios', () => {
    expect(benchmarkEnergy(input('basic', [[100]]))).toBeNull()
    expect(benchmarkEnergy(input('complete', [[100]]))).toBeNull()
    expect(benchmarkEnergy(input('generic-energy', []))).toBeNull()
  })

  it('leaves Voltaic Strafe groups unscored', () => {
    const data = input('vt-energy', [[200], [300]], { difficulty: 'Novice' })
    expect(totals({ ...data, groups: data.groups.map((g, i) => i ? { ...g, name: 'Strafe Tracking' } : g) })).toEqual([200, null])
  })

  it('lifts the Voltaic Advanced cap of 1200 at the top rank', () => {
    const advanced = { difficulty: 'Advanced' }
    expect(benchmarkEnergy(input('vt-energy', [[350], [600]], advanced))).toMatchObject({ overall: 1174.4, groups: [{ total: 1150 }, { total: 1200 }] })
    expect(benchmarkEnergy(input('vt-energy', [[450], [600]], advanced))).toMatchObject({ overall: 1320.7, groups: [{ total: 1250 }, { total: 1400 }] })
  })

  it('ends long cA ladders just below the standard bands', () => {
    const levels = benchmarkEnergy(input('ca-s1', [[100]], { rankCount: 12 }))?.levels
    expect([levels?.[0], levels?.at(-1), levels?.length]).toEqual([900, 1450, 12])
  })

  it.each([
    // kind, scores short of the unlock, their energies, scores past it, their energies
    ['jade-palace', [[800, 0], [550, 0]], [600, 550], [[800, 0], [700, 0]], [800, 700]],
    ['grit-energy', [[600, 600, 600], [400, 400, 400]], [500, 400], [[600, 600, 600], [500, 500, 500]], [600, 500]],
    ['envision-static', [[600, 0], [400, 0]], [500, 400], [[600, 0], [500, 0]], [600, 500]],
  ])('%s frees energy past the last rank only once unlocked', (kind, short, capped, past, free) => {
    expect(totals(input(kind, short, { rankCount: 5 }))).toEqual(capped)
    expect(totals(input(kind, past, { rankCount: 5 }))).toEqual(free)
  })

  it('frees Realm energy when every group is a rank past the last, except on the final difficulty', () => {
    const difficulties = [{ name: 'Easy', rankCount: 5 }, { name: 'Hard', rankCount: 5 }]
    const over = { rankCount: 5, difficulties }
    expect(totals(input('realm-energy', [[800, 800, 800], [550, 550, 550]], over))).toEqual([600, 550])
    expect(totals(input('realm-energy', [[800, 800, 800], [700, 700, 700]], over))).toEqual([800, 700])
    expect(totals(input('realm-energy', [[800, 800, 800]], { ...over, difficulty: 'Hard' }))).toEqual([1000])
  })

  it('scores each scenario where the formula does', () => {
    expect(benchmarkEnergy(input('mh', [[200, 500]]))).toMatchObject({ overall: 285.7, groups: [{ total: null, scenarios: [200, 500] }] })
    expect(benchmarkEnergy(input('ra-s5', [[250, 0, 400]]))?.groups).toEqual([{ total: 325, scenarios: [250, 0, 400] }])
  })

  it('covers the point ladders and half-group averages', () => {
    expect(benchmarkEnergy(input('mira-apex', [[150], [300]]))).toMatchObject({ overall: 20, levels: [10, 20, 30, 40], groups: [{ total: 15 }, { total: 30 }] })
    expect(benchmarkEnergy(input('mira-apex', [[0], [0]]))?.overall).toBe(0)
    expect(benchmarkEnergy(input('dm', [[100], [0]]))).toMatchObject({ overall: 0, groups: [{ total: 100 }, { total: 0 }] })
    expect(benchmarkEnergy(input('iris', [[400, 200, 0, 0]]))).toMatchObject({ overall: 300, groups: [{ total: 300 }] })
  })

  it('is zero until every group has a score', () => {
    expect(overall(input('generic-energy', [[400], [0]]))).toBe(0)
  })
})

it('floorTenth rounds down but forgives floating-point error', () => {
  expect([299.97, 300, 299.99999999999994, 0.1 + 0.2, 0].map(floorTenth)).toEqual([299.9, 300, 300, 0.3, 0])
})
