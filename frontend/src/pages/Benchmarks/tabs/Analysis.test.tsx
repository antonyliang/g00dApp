// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { nextMilestone, rankCounts, scenarioStep } from '../../../lib/benchmarks/rankAnalysis'
import { benchmarkStanding } from '../../../lib/benchmarks/standing'
import type { Benchmark, BenchmarkProgress } from '../../../types/ipc'
import { RankDistributionDonut } from '../../../components/benchmarks/RankDistributionDonut'
import { Doughnut } from 'react-chartjs-2'
import { AnalysisTab } from './Analysis'

vi.mock('react-chartjs-2', () => ({ Bar: () => null, Radar: () => null, Doughnut: vi.fn(() => null) }))
afterEach(cleanup)

const ranks = ['Viridian', 'Cerulean', 'Lavender'].map(name => ({ name, color: '#00ffff' }))
const scenario = (score: number) => ({ name: 'Test ' + score, score, scenarioRank: 3, thresholds: [70, 100, 200, 300] })
const progress: BenchmarkProgress = {
  overallRank: 0, benchmarkProgress: 0, ranks,
  categories: [{ name: 'Tracking', groups: [
    { scenarios: [100, 150].map(scenario) },
    { scenarios: [200, 205, 230, 256].map(scenario) },
  ] }],
}
const bench: Benchmark = {
  benchmarkName: 'Test', abbreviation: 'T', spreadsheetURL: '', color: '', rankCalculation: 'basic', difficulties: [],
}

it('shows counts without hover, plus group and per-scenario progress to the next achieved rank', () => {
  render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
    <AnalysisTab bench={bench} difficultyIndex={0} loading={false} error={null} progress={progress}
      standing={benchmarkStanding(progress, bench, 'All')} />
  </MemoryRouter>)
  const distribution = within(screen.getByLabelText('Scenarios by achieved rank'))
  expect(distribution.queryByText('Unranked')).toBeNull()
  expect(distribution.queryByText('Lavender')).toBeNull()
  expect(distribution.getByText('Viridian').parentElement?.nextElementSibling?.textContent).toBe('2')
  expect(distribution.getByText('Cerulean').parentElement?.nextElementSibling?.textContent).toBe('4')
  expect(screen.getByText('1 / 2 groups at this rank or higher')).toBeTruthy()
  const row = within(screen.getByRole('row', { name: /Test 150/ }))
  expect(row.getByText('150 / 200')).toBeTruthy()
  expect(row.getByText('50')).toBeTruthy()
  expect(row.getByRole<HTMLProgressElement>('progressbar').value).toBe(0.5)
})

it('separates unranked scores from the first band and keeps exact thresholds in the earned rank', () => {
  expect(rankCounts([0, 99, 100, 199, 200, 301].map(scenario), ranks.length)).toEqual([2, 2, 1, 1])
  expect(scenarioStep(scenario(50), ranks)).toMatchObject({ target: 100, fraction: 0.5, remaining: 50 })
  expect(scenarioStep(scenario(100), ranks)).toMatchObject({ target: 200, fraction: 0, remaining: 100 })
  expect(scenarioStep(scenario(301), ranks).next).toBeUndefined()
  expect(scenarioStep({ ...scenario(50), thresholds: [] }, ranks).target).toBeUndefined()
})

it('distinguishes energy requirements from scenario coverage, including the last rank', () => {
  const milestone = (rankCalculation: string, data = progress) =>
    nextMilestone(data, rankCalculation, benchmarkStanding(data, { ...bench, rankCalculation }, 'All'))
  expect(milestone('generic-energy')).toMatchObject({ unit: 'energy', value: 189.1, target: 200 })
  expect(milestone('complete')).toMatchObject({ unit: 'scenarios', value: 4, target: 6 })
  expect(milestone('unknown')).toMatchObject({ unit: 'scenarios', value: 4, target: 6 })
  expect(milestone('basic', { ...progress, categories: [{ name: 'Test', groups: [{ scenarios: [scenario(300)] }] }] })).toBeNull()
})

it('keeps nonempty ranks and their original colors together when an intermediate rank is empty', () => {
  const data = {
    ...progress, ranks: ranks.map((rank, i) => ({ ...rank, color: ['red', 'green', 'blue'][i] })),
    categories: [{ name: 'Tracking', groups: [{ scenarios: [50, 300, 310].map(scenario) }] }],
  }
  render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
    <RankDistributionDonut bench={bench} difficultyIndex={0} progress={data} />
  </MemoryRouter>)
  const distribution = within(screen.getByLabelText('Scenarios by achieved rank'))
  expect(distribution.getAllByRole('term').map(term => term.textContent)).toEqual(['Unranked', 'Lavender'])
  expect(vi.mocked(Doughnut).mock.lastCall?.[0].data).toMatchObject({
    labels: ['Unranked', 'Lavender'],
    datasets: [{ data: [1, 2], backgroundColor: [expect.any(String), 'blue'] }],
  })
})

it('shows the empty state when no scenarios contribute to the distribution', () => {
  render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
    <RankDistributionDonut bench={bench} difficultyIndex={0} progress={{ ...progress, categories: [] }} />
  </MemoryRouter>)
  expect(screen.getByText('No data.')).toBeTruthy()
  expect(screen.queryByLabelText('Scenarios by achieved rank')).toBeNull()
})
