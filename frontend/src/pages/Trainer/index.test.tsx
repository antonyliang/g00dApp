// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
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
    const active = () => within(screen.getByRole('article', { name: 'Active scenario' }))
    await act(async () => store.setScenarios(initialRuns))
    expect(screen.getByRole('heading', { name: 'Alpha' })).toBeTruthy()
    expect(screen.getByRole('img', { name: 'Recent scores, oldest first: 200, 101, 102' })).toBeTruthy()
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('2')
    expect(screen.getByText('Personal best').nextElementSibling?.textContent).toBe('200')
    const firstPoint = screen.getByRole('img', { name: 'Run 1, score 200' })
    fireEvent.focus(firstPoint)
    expect(screen.getByText(/ · 200$/)).toBeTruthy()
    fireEvent.blur(firstPoint)
    expect(screen.queryByText(/Last \d+ runs?/)).toBeNull()
    expect(screen.queryByText(/ · 200$/)).toBeNull()
    const grip = screen.getByTitle('Drag to reorder Alpha')
    const beta = screen.getByRole('button', { name: 'Select Beta' })
    const betaCard = () => within(screen.getByRole('button', { name: 'Select Beta' }))
    expect(betaCard().getByText('1 play')).toBeTruthy()
    expect(beta.textContent).toContain('Any ≥ 75 1 / 2')
    fireEvent.dragStart(grip, { dataTransfer: { setData: vi.fn() } })
    fireEvent.dragOver(beta)
    fireEvent.drop(beta)
    expect(screen.getAllByRole('button', { name: /^Select / })[0]).toBe(beta)
    expect(screen.getByRole('heading', { name: 'Alpha' })).toBeTruthy()
    fireEvent.click(beta)
    const target = active().getByLabelText<HTMLInputElement>('Target score')
    target.focus()
    expect(target.value.substring(target.selectionStart!, target.selectionEnd!)).toBe('75')
    fireEvent.change(target, { target: { value: '76' } })
    expect(beta.textContent).toContain('Any ≥ 76 1 / 2')
    expect(active().queryByRole('button', { name: 'Edit goals' })).toBeNull()
    expect(screen.getByRole('heading', { name: 'Beta' })).toBeTruthy()
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('1')
    expect(active().getByRole('link', { name: 'View scenario history' }).getAttribute('href')).toBe('/scenarios?scenario=Beta')
    fireEvent.click(screen.getByRole('button', { name: 'Select Alpha' }))

    act(() => {
      vi.advanceTimersByTime(1_000)
      store.addScenario(run(250, Date.now(), 'Alpha'))
    })
    const extraPB = screen.getByTitle('250 · new PB · extra — the goal was already met')
    expect(extraPB.classList.contains('text-warning')).toBe(true)
    expect(extraPB.querySelector('svg')).toBeTruthy()
    expect(screen.getByText('+1')).toBeTruthy()
    expect(active().getByText('2/2')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Reset progress for Alpha' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(active().getByText('2/2')).toBeTruthy()
    expect(screen.getByTitle('250 · new PB · extra — the goal was already met')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Reset progress for Alpha' }))
    fireEvent.click(screen.getByRole('button', { name: 'Reset progress' }))
    expect(screen.getByTitle('0 plays counted in this session, at any sensitivity')).toBeTruthy()
    expect(active().getByText('0/2')).toBeTruthy()
    expect(betaCard().getByTitle('1 of 2 qualifying runs')).toBeTruthy()
    expect(screen.queryByTitle('250 · new PB · extra — the goal was already met')).toBeNull()
    expect(screen.getByText('Personal best').nextElementSibling?.textContent).toBe('250')

    expect(active().getByText('Target preview · 95%').nextElementSibling?.textContent).toBe('237.5')
    fireEvent.click(screen.getByRole('button', { name: 'Threshold' }))
    fireEvent.click(screen.getByRole('option', { name: '90%' }))
    expect(active().getByText('Target preview · 90%').nextElementSibling?.textContent).toBe('225')
    expect(active().getByText('+25 vs preview')).toBeTruthy()
    expect(active().queryByText('Goal 100')).toBeNull()
    expect(active().getByLabelText('Goal 100')).toBeTruthy()
    expect(active().getByLabelText<HTMLInputElement>('Target score').value).toBe('100')
    fireEvent.click(screen.getByTitle('Add another goal for Alpha'))
    expect(screen.getByDisplayValue('225')).toBeTruthy()
    expect(screen.getByDisplayValue('100')).toBeTruthy()

    act(() => {
      vi.advanceTimersByTime(1_000)
      store.addScenario(run(230, Date.now(), 'Alpha'))
    })
    expect(active().getByText('1/2')).toBeTruthy()
    expect(betaCard().getByTitle('1 of 2 qualifying runs')).toBeTruthy()

    const lastRunAt = Date.now()
    act(() => vi.advanceTimersByTime(20 * minute - 1))
    expect(active().getByText('1/2')).toBeTruthy()
    expect(betaCard().getByTitle('1 of 2 qualifying runs')).toBeTruthy()
    act(() => vi.advanceTimersByTime(1))
    expect(active().getAllByText('0/2')).toHaveLength(2)
    expect(betaCard().getByTitle('0 of 2 qualifying runs')).toBeTruthy()
    expect(betaCard().getByText('0 plays')).toBeTruthy()

    act(() => store.addScenario(run(90, lastRunAt + 20 * minute, 'Beta')))
    expect(active().getAllByText('0/2')).toHaveLength(2)
    expect(betaCard().getByTitle('1 of 2 qualifying runs')).toBeTruthy()

    view.unmount()
    render(app())
    await act(async () => store.setScenarios([...initialRuns, run(90, lastRunAt + 20 * minute, 'Beta')]))
    expect(active().getAllByText('0/2')).toHaveLength(2)
    expect(betaCard().getByTitle('1 of 2 qualifying runs')).toBeTruthy()
    expect(screen.getByDisplayValue('225')).toBeTruthy()
    fireEvent.change(screen.getAllByLabelText('cm/360')[1], { target: { value: '32.5' } })
    expect(screen.getByRole('progressbar', { name: 'Goal at 32.5 cm/360' })).toBeTruthy()
    const menu = screen.getByRole('button', { name: 'Select Alpha' })
    expect(screen.queryByRole('button', { name: 'All goals' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Select Beta' }))
    expect(screen.getByRole('heading', { name: 'Beta' })).toBeTruthy()
    expect(menu.textContent).toContain('32.5 cm ≥ 225 0 / 2')
    expect(menu.textContent).toContain('Any ≥ 100 0 / 2')
    fireEvent.click(menu)
    expect(screen.queryByLabelText('Chart target')).toBeNull()
    expect(active().getByLabelText('Goal 100')).toBeTruthy()
    expect(screen.getByLabelText('Goal 225')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Threshold' }))
    fireEvent.click(screen.getByRole('option', { name: '85%' }))
    expect(active().getByText('Personal best').nextElementSibling?.textContent).toBe('200')
    expect(active().getByText('Target preview · 85%').nextElementSibling?.textContent).toBe('170')
    expect(screen.getByLabelText('Goal 225')).toBeTruthy()
    expect(screen.getByRole('progressbar', { name: 'Goal at any sensitivity' })).toBeTruthy()

    const recalibrate = screen.getByRole<HTMLButtonElement>('button', { name: 'Recalibrate' })
    expect(screen.getByRole('button', { name: 'Select Beta' }).textContent).toContain('Any ≥ 76')
    fireEvent.click(recalibrate)
    expect(screen.getByDisplayValue('180')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Select Beta' }).textContent).toContain('Any ≥ 85.5')
    expect(recalibrate.disabled).toBe(true)

    // The two sensitivity goals still count separately when their score lines coincide.
    fireEvent.change(active().getAllByLabelText('Target score')[0], { target: { value: '180' } })
    expect(active().getAllByRole('progressbar')).toHaveLength(2)
    expect(active().getAllByLabelText(/^Goal 180$/)).toHaveLength(1)
    expect(active().getByRole('figure').querySelectorAll('line[stroke-dasharray]')).toHaveLength(1)

    const remove = active().getByRole('button', { name: 'Remove scenario' })
    expect(remove.textContent).toBe('')
    fireEvent.click(remove)
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(active().getByRole('heading', { name: 'Alpha' })).toBeTruthy()
    fireEvent.click(active().getByRole('button', { name: 'Remove scenario' }))
    fireEvent.click(screen.getByRole('button', { name: 'Stop tracking' }))
    expect(screen.queryByRole('button', { name: 'Select Alpha' })).toBeNull()
    expect(active().getByRole('heading', { name: 'Beta' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'New menu' }))
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }))
    expect(screen.getByRole('dialog', { name: 'Add scenarios' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Select Beta' })).toBeNull()
  })
})
