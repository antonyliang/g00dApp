// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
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
const initialRuns = [
  run(102, NOW, 'Alpha'),
  run(80, NOW - 30_000, 'Beta'),
  run(101, NOW - minute, 'Alpha'),
  run(200, NOW - 21 * minute, 'Alpha'),
]

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  localStorage.setItem('page:/trainer:period', JSON.stringify('session'))
  api.getScenarioHistory.mockImplementation(async (name: string) => initialRuns.filter(record => record.stats.Scenario === name))
  api.getSettings.mockResolvedValue({ scenarioNotes: {} })
  api.getFavoriteBenchmarks.mockResolvedValue([])
  api.getBenchmarks.mockResolvedValue([])
  api.getAllBenchmarkProgresses.mockResolvedValue({ progresses: {}, failures: {} })
  api.getScenarioPlayCounts.mockResolvedValue({})
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('Trainer session progress', () => {
  it('handles new goals, extra personal bests, a scenario reset, and the session timeout', async () => {
    localStorage.setItem('trainer:thresholdTracker', JSON.stringify([
      { name: 'Alpha', goals: [makeGoal('g1', { threshold: 100 })] },
      { name: 'Beta', goals: [makeGoal('g1', { threshold: 75 })] },
    ]))

    let store: ReturnType<typeof useStoreState>
    function useStoreState() { return useStore(state => state) }
    function ConnectStore() { store = useStoreState(); return null }

    const app = () => (
      <MemoryRouter initialEntries={['/trainer']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <StoreProvider><ConnectStore /><TrainerPage /></StoreProvider>
      </MemoryRouter>
    )
    const view = render(app())
    await act(async () => store.setScenarios(initialRuns))
    expect(screen.getByText('2/2')).toBeTruthy()
    expect(screen.getByText('1/2')).toBeTruthy()
    expect(screen.getByText('PB 200')).toBeTruthy()

    act(() => {
      vi.advanceTimersByTime(1_000)
      store.addScenario(run(250, Date.now(), 'Alpha'))
    })
    const extraPB = screen.getByTitle('250 · new PB · extra — the goal was already met')
    expect(extraPB.classList.contains('text-amber-300')).toBe(true)
    expect(extraPB.querySelector('svg')).toBeTruthy()
    expect(screen.getByText('+1')).toBeTruthy()
    expect(screen.getByText('2/2')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Reset progress for Alpha' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByText('2/2')).toBeTruthy()
    expect(screen.getByTitle('250 · new PB · extra — the goal was already met')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Reset progress for Alpha' }))
    fireEvent.click(screen.getByRole('button', { name: 'Reset progress' }))
    expect(screen.getByTitle('0 plays counted in this period, at any sensitivity')).toBeTruthy()
    expect(screen.getByText('0/2')).toBeTruthy()
    expect(screen.getByText('1/2')).toBeTruthy()
    expect(screen.queryByTitle('250 · new PB · extra — the goal was already met')).toBeNull()
    expect(screen.getByText('PB 250')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Threshold' }))
    fireEvent.click(screen.getByRole('option', { name: '90%' }))
    fireEvent.click(screen.getByTitle('Add another goal for Alpha'))
    expect(screen.getByDisplayValue('225')).toBeTruthy()
    expect(screen.getByDisplayValue('100')).toBeTruthy()

    act(() => {
      vi.advanceTimersByTime(1_000)
      store.addScenario(run(230, Date.now(), 'Alpha'))
    })
    expect(screen.getAllByText('1/2')).toHaveLength(2)

    const lastRunAt = Date.now()
    act(() => vi.advanceTimersByTime(20 * minute - 1))
    expect(screen.getAllByText('1/2')).toHaveLength(2)
    act(() => vi.advanceTimersByTime(1))
    expect(screen.getAllByText('0/2')).toHaveLength(3)

    act(() => store.addScenario(run(90, lastRunAt + 20 * minute, 'Beta')))
    expect(screen.getAllByText('0/2')).toHaveLength(2)
    expect(screen.getByText('1/2')).toBeTruthy()

    view.unmount()
    render(app())
    await act(async () => store.setScenarios([...initialRuns, run(90, lastRunAt + 20 * minute, 'Beta')]))
    expect(screen.getAllByText('0/2')).toHaveLength(2)
    expect(screen.getByText('1/2')).toBeTruthy()
    expect(screen.getByDisplayValue('225')).toBeTruthy()
  })
})
