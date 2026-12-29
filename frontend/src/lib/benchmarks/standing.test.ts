import { describe, expect, it } from 'vitest'
import type { BenchmarkProgress } from '../../types/ipc'
import { benchmarkStanding, rankLabel } from './standing'

const names = ['Silver', 'Gold', 'Platinum']
/** One group per row; ranks start at 100, 200 and 300. */
function progress(scores: number[][], ranks = names): BenchmarkProgress {
  return {
    overallRank: 0, benchmarkProgress: 0, ranks: ranks.map(name => ({ name, color: `#${name}` })),
    categories: [{ name: 'Aim', groups: scores.map((row, i) => ({
      name: String(i),
      scenarios: row.map((score, j) => ({ name: `${i}-${j}`, score, scenarioRank: 0, thresholds: [0, 100, 200, 300] })),
    })) }],
  }
}
const standing = (kind: string, scores: number[][], ranks = names) =>
  benchmarkStanding(progress(scores, ranks), { rankCalculation: kind, difficulties: [] }, 'All')

describe('benchmarkStanding', () => {
  it('shows the rank the benchmark’s own rules give, with the energy left to the next', () => {
    // 200 and 300 have a harmonic mean of 240.
    expect(standing('generic-energy', [[200, 0], [300]])).toMatchObject({
      rank: 2, complete: false, label: 'Gold', color: '#Gold', supported: true,
      energy: { overall: 240 }, next: { rank: { name: 'Platinum' }, energy: 60 },
    })
  })

  it('ranks the same scores differently under different rules', () => {
    const scores = [[300, 0], [100]]
    expect(standing('basic', scores).label).toBe('Silver')
    expect(standing('generic-energy-alt', scores).label).toBe('Silver')
    expect(standing('complete', scores).label).toBe('Unranked')
    expect(standing('generic-energy', [[300, 0], [180]]).label).toBe('Gold')
    expect(standing('basic', [[300, 0], [180]]).label).toBe('Silver')
  })

  it('prefers Complete on a tie', () => {
    expect(standing('basic', [[200], [200]])).toMatchObject({ rank: 2, complete: true, label: 'Gold Complete' })
  })

  it('names an unranked player and still says what the first rank takes', () => {
    expect(standing('generic-energy', [[50], [50]])).toMatchObject({ rank: 0, complete: false, label: 'Unranked', next: { rank: { name: 'Silver' }, energy: 50 } })
    expect(standing('generic-energy', [[50], [50]]).color).toBeUndefined()
    expect(standing('generic-energy', [[300], [0]]).next).toBeNull()
  })

  it('has no next rank at the top, and no energy where ranks are counted', () => {
    expect(standing('generic-energy', [[300], [300]])).toMatchObject({ label: 'Platinum Complete', next: null })
    expect(standing('basic', [[200], [200]])).toMatchObject({ energy: null, next: null })
  })

  it('names a Complete Prismatic Pinnacle on xyz benchmarks only', () => {
    const ranks = ['Savant', 'Mythic', 'Prismatic']
    const all = [[300, 300, 300, 300]]
    expect(standing('xyz', all, ranks).label).toBe('Pinnacle')
    expect(standing('xyz', [[300, 300, 300, 0]], ranks).label).toBe('Prismatic')
    expect(standing('basic', all, ranks).label).toBe('Prismatic Complete')
  })

  it('falls back to Complete for a formula it does not know', () => {
    expect(standing('future', [[200], [300]])).toMatchObject({ label: 'Gold Complete', energy: null, supported: false })
    expect(standing('complete', [[200]]).supported).toBe(true)
  })

  it('survives a benchmark without scenarios', () => {
    expect(standing('basic', [])).toMatchObject({ rank: 0, label: 'Unranked' })
  })
})

it('names Complete ranks like EVXL', () => {
  expect(rankLabel('Gold', true)).toBe('Gold Complete')
  expect(rankLabel('Gold', false)).toBe('Gold')
  expect(['Trainee-', 'Prodigy-', 'Trainee'].map(name => rankLabel(name, true))).toEqual(['Trainee-', 'Prodigy-', 'Trainee Complete'])
})
