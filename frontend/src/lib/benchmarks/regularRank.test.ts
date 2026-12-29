import { describe, expect, it } from 'vitest'
import { regularRank } from './regularRank'
import type { RankInput } from './rankInput'

function input(kind: string, scores: number[][], difficulty = 'Easy'): RankInput {
  const thresholds = [100, 200, 300, 400, 500, 600]
  return {
    kind, difficulty, rankCount: 6, difficulties: [],
    groups: scores.map((group, i) => ({
      category: 'Aim', name: String(i),
      scenarios: group.map((score, j) => ({
        name: String(j), rank: thresholds.filter(t => t <= score).length, thresholds, score,
      })),
    })),
  }
}

describe('EVXL regular ranks', () => {
  it.each([
    ['Viscose S1 Medium', 14, 6], // Lavender
    ['Viscose S2 Medium', 14, 7], // Lavender follows the extra Viridian rank
    ['Anima Micro v2', 4, 5], // Nucleus
  ] as const)('%s requires one winner in each group', (_, count, target) => {
    const data = input('basic', Array(count).fill([0, 0]))
    const thresholds = Array.from({ length: target }, (_, i) => 100 * (i + 1))
    const groups = data.groups.map(g => ({
      ...g, scenarios: [{ name: 'winner', rank: target, score: target * 100, thresholds }, ...g.scenarios],
    }))
    expect(regularRank({ ...data, rankCount: target, groups })).toBe(target)
    expect(regularRank({ ...data, groups: [...groups.slice(1), data.groups[0]] })).toBe(0)
  })

  it('mirrors the last unnamed category used by EVXL for GuLuAir', () => {
    const data = input('basic', [[0], [300]])
    const groups = data.groups.map((g, categoryIndex) => ({ ...g, categoryIndex, category: '' }))
    expect(regularRank({ ...data, groups })).toBe(3)
  })

  it.each([['tpt', 5], ['asb', 8], ['e1se', 6], ['hewchy', 12], ['tsk', 4]] as const)(
    '%s counts scenarios at or above a target', (kind, quota) => {
      const scores = Array(quota - 1).fill(400)
      expect(regularRank(input(kind, [scores], 'Beginner'))).toBe(0)
      expect(regularRank(input(kind, [[...scores, 210]], 'Beginner'))).toBe(2)
    })

  it('allows TSK Ultimate to reach its maximum with eight over-max scores', () => {
    expect(regularRank(input('tsk', [Array(8).fill(610)], 'Ultimate'))).toBe(6)
  })

  it('uses the third best per category for Aimerz+ when it beats basic', () => {
    expect(regularRank(input('aplus-s1', [[500, 300, 400], [0]]))).toBe(3)
  })

  it('includes fractional progress and missing scores in Aimerz alternate', () => {
    expect(regularRank(input('aplus-alt', [[175, 225, 0, 400]]))).toBe(2)
    expect(regularRank(input('aplus-alt', [[174, 225, 0, 400]]))).toBe(1)
  })

  it('awards Community points across the entire pool', () => {
    expect(regularRank(input('cb-s1', [[600, 600, 599]]))).toBe(0)
    expect(regularRank(input('cb-s1', [[600, 600, 600]]))).toBe(1)
  })

  it('accepts two scores in three groups for Aoi', () => {
    expect(regularRank(input('aoi', [[200, 200], [300, 100], [400, 200]]))).toBe(1)
    expect(regularRank(input('真・葵Aim', [[0, 100]], '輝'))).toBe(1)
    expect(regularRank(input('真・葵Aim', [[0, 100]]))).toBe(0)
  })

  it('uses distinct point ladders for MIYU and RXZU', () => {
    expect(regularRank(input('MIYU', [[300, 300, 300, 300]]))).toBe(1)
    expect(regularRank(input('RXZU', [[0, 300]]))).toBe(1)
  })

  it('scores the strongest four in each Revosect S4 category', () => {
    const data = input('ra-s4', Array(3).fill([300, 300, 300, 300, 0]))
    const groups = data.groups.map((g, i) => ({ ...g, category: String(i) }))
    expect(regularRank({ ...data, groups })).toBe(3)
  })

  it.each(['33', 'iris'])('%s discounts groups without half their scores ranked', kind => {
    expect(regularRank(input(kind, [[400, 0, 0, 0]]))).toBe(1)
    expect(regularRank(input(kind, [[400, 200, 0, 0]]))).toBe(3)
  })

  it('only allows missing scenarios on the partial Aimbeast formula', () => {
    expect(regularRank(input('aimbeast', [[400, 0]]))).toBe(0)
    expect(regularRank(input('aimbeast-partial', [[400, 0]]))).toBe(4)
  })

  it('never invents a regular rank for a new formula or Complete-only benchmark', () => {
    expect(regularRank(input('future', [[600]]))).toBe(0)
    expect(regularRank(input('complete', [[600]]))).toBe(0)
  })
})
