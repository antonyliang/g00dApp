import { describe, expect, it } from 'vitest'
import type { BenchmarkProgress } from '../../types/ipc'
import { dailyRanks, rankHistory } from './rankHistory'

const progress: BenchmarkProgress = {
  overallRank: 2, benchmarkProgress: 100,
  ranks: [{ name: 'Silver', color: '#ccc' }, { name: 'Gold', color: '#fc0' }],
  categories: [{ name: 'Aim', groups: [{ scenarios: [
    { name: 'A', thresholds: [0, 30, 50], score: 90, scenarioRank: 2 },
    { name: 'B', thresholds: [0, 10, 20], score: 90, scenarioRank: 2 },
  ] }] }],
}
const completeOnly = { rankCalculation: 'complete', difficulties: [] }
const basic = { rankCalculation: 'basic', difficulties: [] }
const date = '2026-03-07'
const first = { scenario: 'a', score: 50, date, seconds: 60 }

describe('Complete rank history', () => {
  it('requires local scores for every scenario and retains same-day promotions', () => {
    expect(rankHistory([first], progress, completeOnly, 'All')).toEqual([])
    expect(rankHistory([
      first,
      { scenario: 'A', score: 12, date, seconds: 90 },
      { scenario: 'B', score: 9, date, seconds: 120 },
      { scenario: 'B', score: 10, date, seconds: 180 },
      { scenario: 'B', score: 20, date, seconds: 300 },
    ], progress, completeOnly, 'All')).toEqual([{ rank: 1, complete: true, date, seconds: 180 }, { rank: 2, complete: true, date, seconds: 300 }])
  })

  it('counts local runs whose name differs from the benchmark by decoration or casing', () => {
    expect(rankHistory([{ ...first, scenario: '✦ a' }, { scenario: ' B ', score: 10, date, seconds: 90 }], progress, completeOnly, 'All'))
      .toEqual([{ rank: 1, complete: true, date, seconds: 90 }])
  })

  it('records a direct jump without inventing time in a skipped rank', () => {
    expect(rankHistory([first, { scenario: 'B', score: 22, date, seconds: 180 }], progress, completeOnly, 'All'))
      .toEqual([{ rank: 2, complete: true, date, seconds: 180 }])
  })

  it('carries prior ranks through rest days and includes the final day’s last rank', () => {
    const end = '2026-03-09'
    expect(dailyRanks([{ date, rank: 1, complete: false, seconds: 60 }, { date: end, rank: 2, complete: false, seconds: 120 },
      { date: end, rank: 2, complete: true, seconds: 180 }], '2026-03-08', end))
      .toEqual([{ date: '2026-03-08', rank: 1 }, { date: end, rank: 4 }])
    expect(dailyRanks([], date, date)).toEqual([{ date, rank: 0 }])
  })
})

it('awards Viscose Medium Lavender when every subcategory has a Lavender score', () => {
  const scenario = (name: string) => ({
    name, thresholds: [0, 10, 20, 30, 40, 50, 60, 70, 80], score: 80, scenarioRank: 8,
  })
  const medium = {
    ...progress,
    ranks: ['Cinnabar', 'Vermillion', 'Saffron', 'Celadon', 'Cerulean', 'Lavender', 'Indigo', 'Fuchsia']
      .map(name => ({ name, color: '' })),
    categories: [{ name: 'Control Tracking', groups: [
      { name: 'Arm', scenarios: [scenario('A'), scenario('B')] },
      { name: 'Wrist', scenarios: [scenario('C'), scenario('D')] },
    ] }],
  }
  const records = [
    first,
    { scenario: 'B', date, score: 70, seconds: 90 },
    { scenario: 'C', date, score: 59, seconds: 120 },
    { scenario: 'D', date, score: 60, seconds: 180 },
  ]
  expect(rankHistory(records, medium, basic, 'Medium')).toEqual([
    { rank: 5, complete: false, date, seconds: 120 }, { rank: 6, complete: false, date, seconds: 180 },
  ])
  expect(rankHistory(records, medium, completeOnly, 'Medium')).toEqual([{ rank: 5, complete: true, date, seconds: 180 }])
})

it('tracks regular and Complete separately, ignoring lower completions and stale PBs', () => {
  const history = rankHistory([
    { ...first, score: 30 },
    { ...first, scenario: 'B', score: 10, seconds: 120 },
    { ...first, seconds: 180 },
    { ...first, score: 5, seconds: 240 },
    { ...first, scenario: 'B', score: 20, seconds: 300 },
  ], progress, basic, 'All')
  expect(history).toEqual([
    { date, seconds: 60, rank: 1, complete: false },
    { date, seconds: 120, rank: 1, complete: true },
    { date, seconds: 180, rank: 2, complete: false },
    { date, seconds: 300, rank: 2, complete: true },
  ])
})

it('replays energy within a band using the selected difficulty and no remote scores', () => {
  const benchmark = {
    rankCalculation: 'generic-energy',
    difficulties: ['Intermediate', 'Advanced'].map((difficultyName, kovaaksBenchmarkId) => ({
      difficultyName, kovaaksBenchmarkId, sharecode: '', rankColors: { Silver: '', Gold: '' },
    })),
  }
  const groups = progress.categories[0].groups[0].scenarios.map(s => ({ scenarios: [s] }))
  const split = { ...progress, categories: [{ name: 'Aim', groups }] }
  // Advanced starts at 300. Energies 250 and 375 average harmonically to 300.
  const records = [
    { ...first, score: 20 },
    { ...first, scenario: 'B', score: 17.4, seconds: 120 },
    { ...first, scenario: 'B', score: 17.5, seconds: 180 },
  ]
  expect(rankHistory(records, split, benchmark, 'Advanced')).toEqual([{ date, seconds: 180, rank: 1, complete: false }])
  expect(rankHistory(records, split, benchmark, 'Intermediate')).toEqual([])
})

it('scores a scenario listed twice in both places, and only the last of several unnamed categories', () => {
  const group = (...names: string[]) => ({ scenarios: names.map(name => ({ name, thresholds: [0, 10, 20], score: 0, scenarioRank: 0 })) })
  const twice = { ...progress, categories: [{ name: 'Aim', groups: [group('A'), group('A')] }] }
  expect(rankHistory([{ ...first, score: 10 }], twice, basic, 'All')).toEqual([{ date, seconds: 60, rank: 1, complete: true }])
  const unnamed = { ...progress, categories: [{ name: '', groups: [group('B')] }, { name: '', groups: [group('A')] }] }
  expect(rankHistory([first], unnamed, basic, 'All')).toEqual([{ date, seconds: 60, rank: 2, complete: false }])
})

it('reads the energy scale from the rank names', () => {
  const thresholds = [0, 100, 110, 120, 130, 140, 150]
  const groups = ['A', 'B'].map(name => ({ scenarios: [{ name, thresholds, score: 0, scenarioRank: 0 }] }))
  const ranks = (names: string[]) => names.map(name => ({ name, color: '' }))
  const records = [{ ...first, score: 100 }, { ...first, scenario: 'B', score: 122.3, seconds: 120 }]
  const highest = (names: string[]) => rankHistory(records, { ...progress, ranks: ranks(names), categories: [{ name: 'Aim', groups }] },
    { rankCalculation: 'vt-energy', difficulties: [] }, 'Elite (Unofficial)').at(-1)?.rank
  expect(highest(['Grandmaster', 'Nova', 'Astra', 'Celestial', 'Ascended', 'Eclipse'])).toBe(1)
  expect(highest(['Nova', 'Astra', 'Celestial', 'Stellaris', 'Lunara', 'Solara'])).toBe(2)
})

it('stops at the last named rank when a scenario has more thresholds', () => {
  const extra = { ...progress, categories: [{ name: 'Aim', groups: [{ scenarios: [{ name: 'A', thresholds: [0, 10, 20, 30], score: 0, scenarioRank: 0 }] }] }] }
  expect(rankHistory([first], extra, basic, 'All')).toEqual([{ date, seconds: 60, rank: 2, complete: true }])
})

it('keeps the highest rank when a new PB lowers the regular rank', () => {
  const scenarios = ['A', 'B', 'C', 'D'].map(name => ({ name, thresholds: [900, 1000, 1100, 1200, 1300], score: 0, scenarioRank: 0 }))
  const aplus = { ...progress, ranks: ['1', '2', '3', '4'].map(name => ({ name, color: '' })), categories: [{ name: 'Aim', groups: [{ scenarios }] }] }
  const highest = (scores: number[]) => rankHistory(scores.map((score, i) => ({ scenario: 'BCDAA'[i], score, date, seconds: i })),
    aplus, { rankCalculation: 'aplus-alt', difficulties: [] }, 'All').at(-1)
  expect(highest([1150, 1150, 1150, 1400])?.rank).toBe(2)
  expect(highest([1150, 1150, 1150, 1399, 1400])).toEqual({ rank: 3, complete: false, date, seconds: 3 })
})
