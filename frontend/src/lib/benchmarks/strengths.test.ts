import { describe, expect, it } from 'vitest'
import { buildStrengthRows } from './strengths'
import type { BenchmarkProgress } from '../../types/ipc'

const colors = { neutral: '#neutral', accent: '#accent' }
const progress: BenchmarkProgress = {
  ranks: [{ name: 'One', color: '#one' }, { name: 'Two', color: '#two' }], overallRank: 0, benchmarkProgress: 0,
  categories: [
    { name: 'Click', color: '#click', groups: [{ name: 'Static', color: '#static', scenarios: [
      { name: 'B', score: 100, scenarioRank: 1, thresholds: [0, 100, 200] },
      { name: 'A', score: 200, scenarioRank: 2, thresholds: [0, 100, 200] },
    ] }] },
    { name: 'Track', groups: [{ scenarios: [{ name: 'C', score: 50, scenarioRank: 0, thresholds: [0, 100, 200] }] }] },
  ],
}

describe('strength view model', () => {
  it('averages category scores and normalized progress, preserving inputs', () => {
    const before = structuredClone(progress)
    expect(buildStrengthRows(progress, 'category', colors)).toEqual([
      { label: 'Click', value: 75, score: 150, color: '#one', rankName: 'One' },
      { label: 'Track', value: 25, score: 50, color: '#neutral', rankName: 'Unranked' },
    ])
    expect(progress).toEqual(before)
  })
  it('labels named and unnamed groups and orders individual scenarios by strength', () => {
    expect(buildStrengthRows(progress, 'subcategory', colors).map(row => row.label)).toEqual(['Click: Static', 'Track'])
    expect(buildStrengthRows(progress, 'scenario', colors).map(row => [row.label, row.value, row.score])).toEqual([['A', 100, 200], ['B', 50, 100], ['C', 25, 50]])
  })
  it('breaks strength ties alphabetically and uses level-specific fallback colors', () => {
    const unranked = { ...progress, ranks: [], categories: [...progress.categories].reverse() }
    const categories = buildStrengthRows(unranked, 'category', colors)
    expect(categories[0]).toMatchObject({ rankName: 'Unranked', color: '#click' })
    expect(categories[1].color).toBe('#neutral')
    expect(buildStrengthRows(unranked, 'subcategory', colors)[0].color).toBe('#static')
    expect(buildStrengthRows(unranked, 'scenario', colors)[0].color).toBe('#accent')
    const tied = { ...progress, categories: [{ name: 'Z', groups: [] }, { name: 'A', groups: [] }] }
    expect(buildStrengthRows(tied, 'category', colors).map(row => row.label)).toEqual(['A', 'Z'])
  })
  it('names and colors only completed ranks at below-first, exact-first and top boundaries', () => {
    const rows = buildStrengthRows(progress, 'scenario', colors)
    expect(rows.find(row => row.label === 'C')).toMatchObject({ rankName: 'Unranked', color: '#accent' })
    expect(rows.find(row => row.label === 'B')).toMatchObject({ rankName: 'One', color: '#one', value: 50 })
    expect(rows.find(row => row.label === 'A')).toMatchObject({ rankName: 'Two', color: '#two', value: 100 })
  })
  it('handles empty and nonfinite data with usable rows', () => {
    expect(buildStrengthRows({ ...progress, categories: [] }, 'scenario', colors)).toEqual([])
    const invalid = { ...progress, categories: [{ name: 'Invalid', groups: [{ scenarios: [{ name: 'A', score: NaN, scenarioRank: 0, thresholds: [0, 100, 200] }] }] }] }
    expect(buildStrengthRows(invalid, 'category', colors)[0]).toMatchObject({ value: 0, score: 0 })
    expect(buildStrengthRows({ ...progress, categories: [{ name: 'Empty', groups: [] }] }, 'category', colors)[0]).toMatchObject({ value: 0, score: 0 })
  })
  it('ranks a group with null scenarios last instead of failing', () => {
    const sparse: BenchmarkProgress['categories'][number] = JSON.parse('{"name":"Sparse","groups":[{"name":"None","scenarios":null}]}')
    const data = { ...progress, categories: [sparse, ...progress.categories] }
    expect(buildStrengthRows(data, 'category', colors).at(-1)).toMatchObject({ label: 'Sparse', value: 0, score: 0, rankName: 'Unranked' })
    expect(buildStrengthRows(data, 'subcategory', colors).at(-1)).toMatchObject({ label: 'Sparse: None', value: 0, score: 0 })
    expect(buildStrengthRows(data, 'scenario', colors).map(row => row.label)).toEqual(['A', 'B', 'C'])
  })
})
