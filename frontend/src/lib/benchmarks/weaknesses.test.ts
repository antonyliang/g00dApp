import { expect, it } from 'vitest'
import type { Benchmark, BenchmarkProgress, ProgressScenario } from '../../types/ipc'
import { benchmarkWeaknesses } from './weaknesses'

const benchmark: Benchmark = {
  benchmarkName: 'Voltaic', abbreviation: 'VT', rankCalculation: '', color: '', spreadsheetURL: '',
  difficulties: ['Novice', 'Intermediate'].map((difficultyName, index) => ({
    difficultyName, kovaaksBenchmarkId: index + 1, sharecode: '',
  })),
}

const scenario = (name: string, score: number): ProgressScenario => ({
  name, score, scenarioRank: 3, thresholds: [0, 100, 200, 300],
})
const progress = (...scenarios: ProgressScenario[]): BenchmarkProgress => ({
  overallRank: 0, benchmarkProgress: 0,
  ranks: ['Gold', 'Platinum', 'Jade'].map(name => ({ name, color: '#abc' })),
  categories: [{ name: 'Tracking', groups: [{ scenarios }] }],
})
const air = scenario('✦ Air', 100)
const high = scenario('High', 220)
const top = scenario('Top', 300)

it('compares earned ranks across groups using each scenario’s own thresholds', () => {
  const result = benchmarkWeaknesses([benchmark], { 2: {
    ...progress(),
    categories: [{ name: 'Tracking', groups: [
      { scenarios: [air, high] },
      { scenarios: [{ ...top, score: 50, thresholds: [0, 10, 20, 30] }] },
    ] }],
  } })
  expect([...result.keys()]).toEqual(['air'])
  expect(result.get('air')?.evidence).toContain('Voltaic · Intermediate · Tracking')
  expect(result.get('air')?.evidence).toContain('Gold here and a higher rank in 2 of 2')
})

it('requires two distinct ranked peers and a strict majority on the same category and difficulty', () => {
  const partial = progress(air, high, scenario('HIGH', 220), scenario('Low', 99), scenario('Invalid', Infinity))
  const split = { ...partial, categories: [...partial.categories, { name: 'Clicking', groups: [{ scenarios: [top] }] }] }
  expect(benchmarkWeaknesses([benchmark], { 1: split, 2: progress(top) }).size).toBe(0)
  expect(benchmarkWeaknesses([benchmark], { 1: progress(air, high, scenario('Tie', 100)) }).size).toBe(0)
  expect(benchmarkWeaknesses([], { 1: progress(air, high, top) }).size).toBe(0)
})

it('keeps the strongest comparison and clears it once the scenario catches up', () => {
  const small = progress(air, high, top)
  const large = progress(air, top, scenario('A', 310), scenario('B', 320))
  const before = benchmarkWeaknesses([benchmark], { 1: small }).get('air')!
  const after = benchmarkWeaknesses([benchmark], { 1: small, 2: large }).get('air')!
  expect(after.opportunity).toBeGreaterThan(before.opportunity)
  expect(after.evidenceQuality).toBeGreaterThan(before.evidenceQuality)
  expect(after.evidence).toContain('Intermediate')
  expect(benchmarkWeaknesses([benchmark], { 1: progress({ ...air, score: 220 }, high, top) }).size).toBe(0)
})
