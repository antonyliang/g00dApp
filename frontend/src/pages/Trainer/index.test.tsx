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
    expect(screen.getByRole('heading', { name: 'Alpha' })).toBeTruthy()
    expect(screen.getByRole('img', { name: 'Recent scores, oldest first: 200, 101, 102' })).toBeTruthy()
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('2')
    expect(screen.getByText('200')).toBeTruthy()
    const grip = screen.getByTitle('Drag to reorder Alpha')
    const beta = screen.getByRole('button', { name: 'Select Beta' })
    fireEvent.dragStart(grip, { dataTransfer: { setData: vi.fn() } })
    fireEvent.dragOver(beta)
    fireEvent.drop(beta)
    expect(screen.getAllByRole('button', { name: /^Select / })[0]).toBe(beta)
    expect(screen.getByRole('heading', { name: 'Alpha' })).toBeTruthy()
    fireEvent.click(beta)
    expect(screen.getByRole('heading', { name: 'Beta' })).toBeTruthy()
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('1')
    expect(screen.getByRole('link', { name: 'View scenario history' }).getAttribute('href')).toBe('/scenarios?scenario=Beta')
    fireEvent.click(screen.getByRole('button', { name: 'Select Alpha' }))
    fireEvent.click(screen.getByRole('button', { name: 'Edit goals' }))

    act(() => {
      vi.advanceTimersByTime(1_000)
      store.addScenario(run(250, Date.now(), 'Alpha'))
    })
    const extraPB = screen.getByTitle('250 · new PB · extra — the goal was already met')
    expect(extraPB.classList.contains('text-warning')).toBe(true)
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
    expect(screen.getByTitle('1 of 2 qualifying runs')).toBeTruthy()
    expect(screen.queryByTitle('250 · new PB · extra — the goal was already met')).toBeNull()
    expect(screen.getByText('Personal best').nextElementSibling?.textContent).toBe('250')

    fireEvent.click(screen.getByRole('button', { name: 'Threshold' }))
    fireEvent.click(screen.getByRole('option', { name: '90%' }))
    fireEvent.click(screen.getByTitle('Add another goal for Alpha'))
    expect(screen.getByDisplayValue('225')).toBeTruthy()
    expect(screen.getByDisplayValue('100')).toBeTruthy()

    act(() => {
      vi.advanceTimersByTime(1_000)
      store.addScenario(run(230, Date.now(), 'Alpha'))
    })
    expect(screen.getByText('1/2')).toBeTruthy()
    expect(screen.getByTitle('1 of 2 qualifying runs')).toBeTruthy()

    const lastRunAt = Date.now()
    act(() => vi.advanceTimersByTime(20 * minute - 1))
    expect(screen.getByText('1/2')).toBeTruthy()
    expect(screen.getByTitle('1 of 2 qualifying runs')).toBeTruthy()
    act(() => vi.advanceTimersByTime(1))
    expect(screen.getAllByText('0/2')).toHaveLength(2)
    expect(screen.getByTitle('0 of 2 qualifying runs')).toBeTruthy()

    act(() => store.addScenario(run(90, lastRunAt + 20 * minute, 'Beta')))
    expect(screen.getAllByText('0/2')).toHaveLength(2)
    expect(screen.getByTitle('1 of 2 qualifying runs')).toBeTruthy()

    view.unmount()
    render(app())
    await act(async () => store.setScenarios([...initialRuns, run(90, lastRunAt + 20 * minute, 'Beta')]))
    fireEvent.click(screen.getByRole('button', { name: 'Edit goals' }))
    expect(screen.getAllByText('0/2')).toHaveLength(2)
    expect(screen.getByTitle('1 of 2 qualifying runs')).toBeTruthy()
    expect(screen.getByDisplayValue('225')).toBeTruthy()
    fireEvent.change(screen.getAllByLabelText('cm/360')[1], { target: { value: '32.5' } })
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(screen.getByRole('progressbar', { name: 'Goal at 32.5 cm/360' })).toBeTruthy()
    expect(screen.getByRole('progressbar', { name: 'Goal at any sensitivity' })).toBeTruthy()
  })
})
