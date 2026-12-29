// @vitest-environment jsdom
// Its own file because useUIState caches the tracker list at module level, so a
// second render in index.test.tsx would inherit that test's tracked scenarios.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useThresholdTracker } from '../../hooks/useThresholdTracker'
import { StoreProvider, useStore } from '../../hooks/useStore'
import { NOW, run } from '../../lib/analysis/testFixtures'
import { makeGoal } from '../../lib/trainer/tracker'
import { TrainerPage } from './index'

const api = vi.hoisted(() => ({
  getScenarioHistory: vi.fn(),
  getSettings: vi.fn(),
  getBenchmarks: vi.fn(),
  getFavoriteBenchmarks: vi.fn(),
  getAllBenchmarkProgresses: vi.fn(),
  getScenarioPlayCounts: vi.fn(),
}))
vi.mock('../../lib/internal', () => api)
vi.mock('../../../wailsjs/runtime', () => ({ EventsOn: () => () => {} }))

const minute = 60_000
const runs = [
  run(102, NOW, 'Alpha'),
  run(101, NOW - minute, 'Alpha'),
]

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  localStorage.setItem('page:/trainer:period', JSON.stringify('session'))
  localStorage.setItem('trainer:thresholdTracker', JSON.stringify([
    { name: 'Alpha', goals: [makeGoal('g1', { threshold: 100 })] },
  ]))
  api.getScenarioHistory.mockImplementation(async (name: string) => runs.filter(r => r.stats.Scenario === name))
  api.getSettings.mockResolvedValue({ scenarioNotes: {} })
  api.getFavoriteBenchmarks.mockResolvedValue(['VT-S5'])
  api.getBenchmarks.mockResolvedValue([{
    benchmarkName: 'S5', abbreviation: 'VT', color: '#0af', rankCalculation: '', spreadsheetURL: '',
    difficulties: [{ difficultyName: 'Novice', kovaaksBenchmarkId: 1, sharecode: '' }],
  }])
  api.getAllBenchmarkProgresses.mockResolvedValue({
    progresses: {
      1: {
        overallRank: 0,
        benchmarkProgress: 0,
        ranks: [{ name: 'Iron', color: '#888' }, { name: 'Gold', color: '#fc0' }],
        categories: [{ name: 'Clicking', groups: [{ name: 'g', scenarios: [
          { name: 'Alpha', score: 102, scenarioRank: 1, thresholds: [0, 50, 150] },
        ] }] }],
      },
    },
    failures: {},
  })
  // Raw on-disk names, which can differ from benchmark names in casing.
  api.getScenarioPlayCounts.mockResolvedValue({ alpha: 57 })
})

afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.useRealTimers()
})

describe('Trainer play counts', () => {
  it('shows session plays in the scenario header and all-time plays in the benchmark row', async () => {
    function useStoreState() { return useStore(state => state) }
    let store!: ReturnType<typeof useStoreState>
    function ConnectStore() { store = useStoreState(); return null }

    render(
      <MemoryRouter initialEntries={['/trainer']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <StoreProvider><ConnectStore /><TrainerPage /></StoreProvider>
      </MemoryRouter>,
    )
    await act(async () => store.setScenarios([]))
    expect(within(screen.getByRole('figure')).getByText('Iron 50')).toBeTruthy()
    await act(async () => store.setScenarios(runs))

    expect(screen.getByTitle('2 plays counted in this period, at any sensitivity')).toBeTruthy()
    expect(screen.getByText('57')).toBeTruthy()
    const row = within(screen.getByRole('region', { name: 'Active scenario ranks' }))
    expect(row.getByText('Iron')).toBeTruthy()
    fireEvent.click(row.getByRole('button', { name: 'Rank column settings for VT S5 · Novice' }))
    const dialog = within(screen.getByRole('dialog'))
    fireEvent.click(dialog.getByRole('tab', { name: 'On' }))
    fireEvent.click(dialog.getByLabelText('Target number of visible rank columns'))
    fireEvent.click(screen.getByRole('option', { name: '1' }))
    expect(row.queryByText('Iron')).toBeNull()
    expect(row.getByText('Gold')).toBeTruthy()
    expect(dialog.getByRole('button', { name: 'Iron' }).hasAttribute('disabled')).toBe(true)
    expect(localStorage.getItem('page:/benchmarks:bench:visibility:1:autoHide')).toBe('true')
    expect(localStorage.getItem('page:/benchmarks:bench:visibility:1:count')).toBe('1')
    fireEvent.click(dialog.getByRole('tab', { name: 'Off' }))
    fireEvent.click(dialog.getByRole('button', { name: 'Iron' }))
    expect(row.queryByText('Iron')).toBeNull()
    fireEvent.click(dialog.getByRole('button', { name: 'Reset All' }))
    expect(row.getByText('Iron')).toBeTruthy()
    fireEvent.click(dialog.getByLabelText('Close dialog'))
  })
})

it('scrolls the Played ranks independently with no scenarios in Training Progress', async () => {
  function Setup() {
    const { clearAll } = useThresholdTracker()
    const { setScenarios } = useStore(s => s)
    return <button onClick={() => { clearAll(); setScenarios(runs) }}>Load untracked runs</button>
  }
  render(
    <MemoryRouter initialEntries={['/trainer']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <StoreProvider><Setup /><TrainerPage /></StoreProvider>
    </MemoryRouter>,
  )
  await act(async () => { fireEvent.click(screen.getByText('Load untracked runs')) })
  const played = screen.getByRole('region', { name: 'Played scenarios' })
  expect(within(played).getByRole('button', { name: /Rank column settings/ })).toBeTruthy()
  const scrollBy = vi.fn()
  Object.defineProperties(played, {
    clientWidth: { value: 600 }, scrollWidth: { value: 1000 }, scrollBy: { value: scrollBy },
  })
  fireEvent.scroll(played)
  expect(screen.queryByTitle('Stop tracking Alpha')).toBeNull()
  fireEvent.click(within(played).getByRole('button', { name: 'Show higher ranks' }))
  expect(scrollBy).toHaveBeenCalledWith(expect.objectContaining({ left: expect.any(Number) }))
  expect(scrollBy.mock.calls[0][0].left).toBeGreaterThan(0)
  played.scrollLeft = 400
  fireEvent.scroll(played)
  expect(within(played).getByRole('button', { name: 'Show higher ranks' }).hasAttribute('disabled')).toBe(true)
  fireEvent.click(within(played).getByRole('button', { name: 'Show lower ranks' }))
  expect(scrollBy.mock.calls[1][0].left).toBeLessThan(0)
})
