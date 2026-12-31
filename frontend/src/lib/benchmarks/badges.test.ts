import { expect, it } from 'vitest'
import type { Benchmark, BenchmarkProgress } from '../../types/ipc'
import { benchmarkBadges } from './badges'

const voltaic: Benchmark = {
  benchmarkName: 'Voltaic S5', abbreviation: 'VT', rankCalculation: '', color: '', spreadsheetURL: '',
  difficulties: ['Novice', 'Intermediate', 'Advanced'].map((difficultyName, i) =>
    ({ difficultyName, kovaaksBenchmarkId: i + 1, sharecode: '' })),
}
const progress = (names: string[], score: number): BenchmarkProgress => ({
  overallRank: 0, benchmarkProgress: 0, ranks: names.map(name => ({ name, color: '#abc' })),
  categories: [{ name: 'Tracking', groups: [{ scenarios: [
    { name: '✦ Air', score, scenarioRank: 2, thresholds: [0, 100, 200] },
  ] }] }],
})

it('keeps one earned rank per favorite using cleared thresholds and difficulty order', () => {
  const viscose = { ...voltaic, benchmarkName: 'Viscose Benchmarks S2',
    difficulties: [{ difficultyName: 'Medium', kovaaksBenchmarkId: 4, sharecode: '' }] }
  const results = benchmarkBadges([voltaic, viscose], {
    1: progress(['Silver', 'Gold'], 210), 2: progress(['Jade', 'Master'], 100),
    3: progress(['Grandmaster'], 99), 4: progress(['Lavender'], 150),
  })
  expect(results.get('air')).toMatchObject([
    { title: 'Voltaic S5 · Intermediate', rank: { name: 'Jade', color: '#abc' } },
    { title: 'Viscose Benchmarks S2 · Medium', rank: { name: 'Lavender' } },
  ])
  expect(results.has('air easy')).toBe(false)
})

it('shows membership below the first rank and tolerates unavailable difficulties', () => {
  const results = benchmarkBadges([voltaic], { 1: progress(['Silver'], 90) })
  expect(results.get('air')).toMatchObject([{ title: 'Voltaic S5 · Novice', rank: undefined }])
  expect(benchmarkBadges([], { 1: progress(['Silver'], 150) }).size).toBe(0)
})
