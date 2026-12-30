// @vitest-environment jsdom
// Drives the real Overview and Progress tabs, which index.test.tsx replaces.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearScenarioHistory } from '../../hooks/useScenarioHistory'
import { StoreProvider, useStore } from '../../hooks/useStore'
import { NOW, run } from '../../lib/analysis/testFixtures'
import type { ScenarioRecord, TrainingStats } from '../../types/ipc'
import { ScenariosPage } from '../Scenarios'
import { StatsPage } from '../Stats'
import { SessionsPage } from './index'

const api = vi.hoisted(() => ({
  LaunchScenario: vi.fn(), getTrainingStats: vi.fn(), getScenarioHistory: vi.fn(), getScenarioPlayCounts: vi.fn(), getSettings: vi.fn(),
  getBenchmarks: vi.fn(), getFavoriteBenchmarks: vi.fn(), getAllBenchmarkProgresses: vi.fn(), getBenchmarkProgress: vi.fn(),
}))
vi.mock('../../../wailsjs/go/main/App', () => ({ LaunchScenario: api.LaunchScenario }))
vi.mock('../../lib/internal', () => api)
vi.mock('../../../wailsjs/runtime', () => ({ EventsOn: () => () => {} }))
vi.mock('react-chartjs-2', async () => {
  const { forwardRef } = await import('react')
  type LineProps = { data: { datasets: { label?: string; data: unknown[] }[] } }
  const Empty = forwardRef(() => null)
  const Line = forwardRef<unknown, LineProps>(({ data }, _ref) => {
    const score = data.datasets.find(d => d.label === 'Score')
    return score ? <output aria-label="Charted scores">{score.data.join(',')}</output> : null
  })
  const Scatter = ({ data }: LineProps) => {
    const counts = data.datasets.find(d => d.label === 'Sensitivity counts')
    return counts ? <output aria-label="Charted sensitivities">{counts.data.map(point => (point as { x: number }).x).join(',')}</output> : null
  }
  return { Line, Bar: Empty, Scatter, Radar: Empty, Doughnut: Empty }
})
vi.mock('react-virtualized', async importOriginal => ({
  ...await importOriginal<typeof import('react-virtualized')>(),
  AutoSizer: ({ children }: { children: (size: { width: number }) => ReactNode }) => children({ width: 960 }),
}))

const DAY = 86_400_000
const loaded = [run(10, NOW, 'Recent A'), run(9, NOW - 60_000, 'Recent B'), run(30, NOW - 120_000, '✦ ADAD Trance')]
const trained = (name: string) => ({ name, runs: 2, seconds: 60, avgScore: 1, bestScore: 2 })
const stats: TrainingStats = {
  records: [], days: [{ date: '2026-10-24', runs: 1, seconds: 60 }], skippedFiles: 0,
  scenarios: [trained('Old Scenario'), trained('✦ Old Decorated'), trained('ADAD Trance'), trained('Recent B')],
}

let store: { setScenarios: (items: ScenarioRecord[]) => void; addScenario: (item: ScenarioRecord) => void }
const Connect = () => { store = useStore(s => s); return null }
const settle = () => act(async () => { await vi.advanceTimersByTimeAsync(0) })
const dropdown = () => within(screen.getByRole('region', { name: /details$/ })).getAllByRole('button', { name: 'Scenario' })[0]
const chartedScores = () => screen.getByLabelText('Charted scores').textContent

async function renderAt(path: string, runs: ScenarioRecord[] = loaded) {
  render(
    <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <StoreProvider><Connect /><Routes>
        <Route path="/sessions" element={<SessionsPage />} />
        <Route path="/stats" element={<StatsPage />} />
        <Route path="/scenarios" element={<ScenariosPage />} />
      </Routes></StoreProvider>
    </MemoryRouter>,
  )
  act(() => store.setScenarios(runs))
  await settle()
}
async function openFromStats(name: string) {
  await renderAt('/stats')
  fireEvent.click(screen.getByTitle(`Open ${name} in Sessions`))
  await settle()
}

const histories: Record<string, ScenarioRecord[]> = {
  'Old Scenario': [run(500, NOW - 90 * DAY, 'Old Scenario'), run(400, NOW - 91 * DAY, 'Old Scenario')],
  // The backend answers a benchmark's spelling with the runs saved under the local one.
  'Old Decorated': [run(70, NOW - 80 * DAY, '✦ Old Decorated'), run(60, NOW - 81 * DAY, '✦ Old Decorated')],
  '✦ ADAD Trance': [run(30, NOW - 120_000, '✦ ADAD Trance'), run(20, NOW - 70 * DAY, '✦ ADAD Trance')],
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW + 1000)
  vi.resetAllMocks()
  clearScenarioHistory()
  api.getTrainingStats.mockResolvedValue(stats)
  api.getScenarioHistory.mockImplementation(async (name: string) => histories[name] ?? loaded.filter(r => r.stats.Scenario === name))
  api.getScenarioPlayCounts.mockResolvedValue({})
  api.getSettings.mockResolvedValue({ statsDir: '/stats' })
  api.getBenchmarks.mockResolvedValue([])
  api.getFavoriteBenchmarks.mockResolvedValue([])
  api.getAllBenchmarkProgresses.mockResolvedValue({ progresses: {}, failures: {} })
})
afterEach(() => { cleanup(); vi.useRealTimers() })

describe('opening a scenario from Stats', () => {
  it('shows the full history of a scenario with no loaded runs and lists it in the picker', async () => {
    await openFromStats('Old Scenario')
    expect(dropdown().textContent).toBe('Old Scenario')
    expect(chartedScores()).toBe('400,500')
    fireEvent.click(dropdown())
    expect(screen.getAllByRole('option').map(o => o.textContent)).toContain('Old Scenario')

    act(() => store.addScenario(run(11, NOW + 500, 'Recent A')))
    await settle()
    expect(dropdown().textContent).toBe('Old Scenario')
  })

  it('opens the local spelling of a scenario that is loaded under a decorated name', async () => {
    await openFromStats('ADAD Trance')
    expect(dropdown().textContent).toBe('✦ ADAD Trance')
    expect(chartedScores()).toBe('20,30')
  })

  it('opens a loaded scenario other than the last played one', async () => {
    await openFromStats('Recent B')
    expect(dropdown().textContent).toBe('Recent B')
    expect(chartedScores()).toBe('9')
  })
})

describe('Progress tab', () => {
  it('charts records returned under the local name for an unloaded benchmark name', async () => {
    await renderAt('/sessions?scenario=Old%20Decorated')
    expect(dropdown().textContent).toBe('Old Decorated')
    expect(chartedScores()).toBe('60,70')
  })

  it('follows the last played scenario again once Auto is turned on', async () => {
    await renderAt('/sessions?scenario=Old%20Scenario')
    fireEvent.click(within(screen.getByText('Auto').parentElement!).getByText('On'))
    await settle()
    expect(dropdown().textContent).toBe('Recent A')
    act(() => store.addScenario(run(12, NOW + 500, 'Recent B')))
    await settle()
    expect(dropdown().textContent).toBe('Recent B')
  })
})

describe('Overview and Scenarios with a shared selection', () => {
  it('shows a session scenario in Overview without losing the selection', async () => {
    await renderAt('/sessions?scenario=Old%20Scenario')
    fireEvent.click(screen.getByRole('button', { name: 'Overview' }))
    expect(dropdown().textContent).toBe('Recent A')
    fireEvent.click(screen.getByRole('button', { name: 'Progress (all)' }))
    expect(dropdown().textContent).toBe('Old Scenario')
  })

  it('matches a benchmark spelling to the session run in Overview', async () => {
    await renderAt('/sessions?scenario=ADAD%20Trance')
    fireEvent.click(screen.getByRole('button', { name: 'Overview' }))
    expect(dropdown().textContent).toBe('✦ ADAD Trance')
    expect(chartedScores()).toBe('30')
  })

  it('keeps the selection on the Scenarios page, even before any run is loaded', async () => {
    await renderAt('/sessions?scenario=Old%20Scenario')
    cleanup()
    await renderAt('/scenarios', [])
    expect(screen.getByRole('region', { name: /details$/ }).textContent).toContain('Old Scenario')
    act(() => store.setScenarios(loaded))
    await settle()
    expect(screen.getByRole('region', { name: /details$/ }).textContent).toContain('Old Scenario')
    expect(chartedScores()).toBe('400,500')
    cleanup()
    await renderAt('/sessions')
    expect(dropdown().textContent).toBe('Old Scenario')
  })

  it('plays the selected scenario from Review and keeps its history open through a retry', async () => {
    api.LaunchScenario.mockRejectedValueOnce(new Error('Steam unavailable')).mockResolvedValueOnce(undefined)
    await renderAt('/scenarios?scenario=ADAD%20Trance')
    const detail = within(screen.getByRole('region', { name: 'Scenarios details' }))
    const play = detail.getByRole('button', { name: 'Play ✦ ADAD Trance in KovaaK’s' })
    expect(api.LaunchScenario).not.toHaveBeenCalled()
    fireEvent.click(play)
    await settle()
    expect(api.LaunchScenario).toHaveBeenCalledWith('✦ ADAD Trance')
    expect(detail.getByRole('alert').textContent).toContain('Steam unavailable')
    fireEvent.click(play)
    await settle()
    expect(api.LaunchScenario).toHaveBeenCalledTimes(2)
    expect(detail.queryByRole('alert')).toBeNull()
    expect(chartedScores()).toBe('20,30')
  })

  it('honours a scenario requested in the Scenarios URL', async () => {
    await renderAt('/scenarios?scenario=ADAD%20Trance')
    expect(screen.getByRole('region', { name: /details$/ }).textContent).toContain('✦ ADAD Trance')
    fireEvent.click(screen.getByRole('button', { name: /^Recent B/ }))
    await settle()
    expect(chartedScores()).toBe('9')
  })
})

it('defaults to most recently played and searches across the scenario list', async () => {
  await renderAt('/scenarios', [run(1, NOW - 120000, 'Alpha'), run(2, NOW, 'Zulu')])
  expect(screen.getByRole('button', { name: 'Sort' }).textContent).toContain('Most recently played')
  const results = within(screen.getByRole('navigation'))
  expect(results.getAllByRole('button')[0].textContent).toContain('Zulu')
  fireEvent.change(screen.getByRole('textbox', { name: 'Search scenarios' }), { target: { value: 'alp' } })
  fireEvent.click(results.getByRole('button'))
  await settle()
  expect(screen.getByRole('region', { name: 'Scenarios details' }).textContent).toContain('Alpha')
})

it('opens the session breakdown and drills into the chosen scenario without changing sessions', async () => {
  await renderAt('/sessions?scenario=Recent%20A', [...loaded, run(11, NOW - 90_000, 'Recent B')])
  fireEvent.click(screen.getByRole('button', { name: 'Overview' }))
  const roster = within(screen.getByRole('region', { name: 'Played this session' }))
  fireEvent.click(roster.getByRole('button', { name: /Recent B.*2 runs.*Best 11/ }))
  expect(dropdown().textContent).toBe('Recent B')
  expect(chartedScores()).toBe('11,9')
  fireEvent.click(roster.getByRole('button', { name: /Played this session/ }))
  expect(roster.queryByRole('button', { name: /Recent B/ })).toBeNull()
  expect(chartedScores()).toBe('11,9')
})

it('shows all three analyses together in order and updates them when switching scenarios', async () => {
  const runs = [
    run(14, NOW, 'Air', { 'cm/360': 20 }),
    run(10, NOW - 60_000, 'Pasu', { 'cm/360': 40 }),
    run(7, NOW - 120_000, 'Pasu', { 'cm/360': 35 }),
  ]
  api.getScenarioHistory.mockImplementation(async (name: string) => runs.filter(r => r.stats.Scenario === name))
  await renderAt('/scenarios?scenario=Air', runs)
  const detail = within(screen.getByRole('region', { name: 'Scenarios details' }))
  expect(detail.getAllByRole('region').map(section => section.getAttribute('aria-label'))).toEqual([
    'Historical performance', 'Performance vs sens', 'Plays per day',
  ])
  expect(detail.queryByRole('tab', { name: /Performance|Plays per day/ })).toBeNull()
  expect(chartedScores()).toBe('14')
  expect(detail.getByLabelText('Charted sensitivities').textContent).toBe('20')
  expect(detail.getByText('Plays per day (last 30 days) · 1 total')).toBeTruthy()

  fireEvent.click(screen.getByRole('button', { name: /^Pasu/ }))
  await settle()
  expect(chartedScores()).toBe('7,10')
  expect(detail.getByLabelText('Charted sensitivities').textContent).toBe('35,40')
  expect(detail.getByText('Plays per day (last 30 days) · 2 total')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Add to menu' }))
  expect(screen.getByRole('button', { name: 'Open in Train' })).toBeTruthy()
})

it('shows ranks by default across Review and remembers an opt-out for just that chart', async () => {
  await renderAt('/scenarios?scenario=Recent%20B')
  const rankToggles = () => screen.getAllByText('Benchmark ranks').map(label => within(label.parentElement!))
  expect(rankToggles()[0].getByRole('tab', { selected: true }).textContent).toBe('On')
  fireEvent.click(rankToggles()[0].getByRole('tab', { name: 'Off' }))

  cleanup()
  await renderAt('/sessions?scenario=Recent%20B')
  expect(rankToggles().map(toggle => toggle.getByRole('tab', { selected: true }).textContent)).toEqual(['On', 'On'])
  fireEvent.click(screen.getByRole('button', { name: 'Overview' }))
  expect(rankToggles()[0].getByRole('tab', { selected: true }).textContent).toBe('On')

  cleanup()
  await renderAt('/scenarios?scenario=Recent%20B')
  expect(rankToggles()[0].getByRole('tab', { selected: true }).textContent).toBe('Off')
  fireEvent.click(rankToggles()[0].getByRole('tab', { name: 'On' }))
})
