// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useRatingRuns } from '../../hooks/useRatingRuns'
import { useThresholdTracker } from '../../hooks/useThresholdTracker'
import { useUIState } from '../../hooks/useUIState'
import { addTracked } from '../../lib/trainer/tracker'
import type { Menu } from '../../lib/trainer/menu'
import { TrainingInsightsPage } from './index'

const benchmarks = vi.hoisted(() => ({ data: vi.fn(), load: vi.fn() }))
vi.mock('../../hooks/useBenchmarkData', () => ({ useBenchmarkData: benchmarks.data }))
vi.mock('../../lib/internal', () => ({ getAllBenchmarkProgresses: benchmarks.load }))

const play = vi.hoisted(() => vi.fn())
vi.mock('../../hooks/useRatingRuns', () => ({ useRatingRuns: vi.fn() }))
vi.mock('../../hooks/useScenarioLaunch', () => ({ useScenarioLaunch: () => ({ play }) }))
vi.mock('../../hooks/useNow', () => ({ useNow: () => new Date(2026, 0, 21, 12).getTime() }))

const runs = ['Focus', 'Air', 'Click'].flatMap(name =>
  Array.from({ length: 48 }, (_, i) => ({
    name, date: '2026-01-' + (15 + Math.floor(i / 8)) + ' 12:00:00',
    score: i < 24 ? 100 : name === 'Focus' ? 80 : 120,
  })))
const original = addTracked([], 'Existing', 0.9)

function setup() {
  const { result } = renderHook(() => ({
    tracker: useThresholdTracker(),
    menus: useUIState<Menu[]>('trainer:menus', []),
    hidden: useUIState('insights:hidden', {}),
  }))
  act(() => {
    result.current.hidden[1]({})
    result.current.tracker.startMenu(original, 'Daily', 'Existing', 123)
    result.current.menus[1]([
      { name: 'Daily', favorite: true, items: original },
      { name: 'Warmup', favorite: false, items: original, paused: { items: original, selection: 'Existing', cutoff: 70 } },
    ])
  })
  render(<MemoryRouter><TrainingInsightsPage /></MemoryRouter>)
  return result
}

beforeEach(() => {
  benchmarks.data.mockReturnValue({ favorites: [], byId: {} })
  vi.mocked(useRatingRuns).mockReturnValue({ runs: [...runs,
    { name: 'Focus Easy', date: '2026-01-20 10:00:00', score: 100 },
    { name: 'Click', date: '2026-01-21 10:00:00', score: 100 },
  ], error: null })
})
afterEach(() => { cleanup(); vi.clearAllMocks() })

it('lets the user inspect evidence, pick a sibling and add to the active session without touching its plan', () => {
  const result = setup()
  const card = within(screen.getByRole('heading', { name: 'Focus' }).closest('article')!)
  expect(card.queryByText('Why this recommendation?')).toBeNull()
  expect(card.getByText(/-20.0%/)).toBeTruthy()
  fireEvent.change(card.getByRole('combobox'), { target: { value: 'Focus Easy' } })
  fireEvent.click(card.getByText('Play'))
  expect(play).toHaveBeenCalledWith('Focus Easy')
  expect(card.getByRole('link', { name: 'Focus Easy' }).getAttribute('href')).toBe('/scenarios?scenario=Focus%20Easy')
  fireEvent.click(card.getByText('Add to menu'))
  expect(card.getByRole<HTMLButtonElement>('button', { name: 'In menu' }).disabled).toBe(true)
  const article = card.getByRole('heading').closest('article')!
  expect(article.classList.contains('grayscale')).toBe(true)
  fireEvent.change(card.getByRole('combobox'), { target: { value: 'Focus' } })
  expect(article.classList.contains('grayscale')).toBe(false)
  expect(result.current.tracker.tracked.map(item => item.name)).toEqual(['Existing', 'Focus Easy'])
  expect(result.current.tracker.clearedAt).toBe(123)
  expect(result.current.tracker.selection).toBe('Existing')
  expect(result.current.menus[0][0].items).toEqual(original)
})

it('adds across filters to a paused menu without switching or clearing progress', () => {
  const result = setup()
  fireEvent.change(screen.getByRole('combobox', { name: 'Add to' }), { target: { value: 'saved:Warmup' } })
  fireEvent.click(screen.getByLabelText('Select Focus'))
  fireEvent.click(screen.getByRole('button', { name: /Momentum ·/ }))
  fireEvent.click(screen.getByLabelText('Select Air'))
  fireEvent.click(screen.getByText('Add 2 to menu'))
  const air = screen.getByLabelText('Select Air').closest('article')!
  expect(air.classList.contains('grayscale')).toBe(true)
  fireEvent.change(screen.getByRole('combobox', { name: 'Add to' }), { target: { value: 'current' } })
  expect(air.classList.contains('grayscale')).toBe(false)
  expect(result.current.menus[0][1].paused).toMatchObject({
    cutoff: 70, selection: 'Existing', items: [original[0], { name: 'Focus' }, { name: 'Air' }],
  })
  expect(result.current.tracker.tracked).toEqual(original)
})

it('previews a new menu, excludes today, swaps scenarios and saves only the preview', () => {
  const result = setup()
  fireEvent.change(screen.getByRole('combobox', { name: 'Add to' }), { target: { value: 'new' } })
  fireEvent.change(screen.getByLabelText('New menu name'), { target: { value: 'daily' } })
  expect(screen.getByRole('alert').textContent).toContain('in use')
  fireEvent.change(screen.getByLabelText('New menu name'), { target: { value: 'Practice' } })
  fireEvent.click(screen.getByText('Build recommended menu'))
  const dialog = within(screen.getByRole('dialog'))
  fireEvent.change(dialog.getByLabelText('Number of scenarios'), { target: { value: '1' } })
  fireEvent.click(dialog.getByText('Preview menu'))
  expect(dialog.queryByRole('option', { name: 'Click' })).toBeNull()
  const replacement = dialog.getByRole<HTMLOptionElement>('option', { name: 'Air' })
  fireEvent.change(dialog.getByLabelText('Scenario 1'), { target: { value: replacement.value } })
  fireEvent.click(dialog.getByText('Add 1 to menu'))
  expect(result.current.menus[0][2]).toMatchObject({ name: 'Practice', items: [{ name: 'Air' }] })
  expect(result.current.tracker.tracked).toEqual(original)
})

it('keeps dismissed and snoozed items out of recommendations until restored', () => {
  setup()
  fireEvent.click(screen.getAllByRole('button', { name: 'Dismiss' })[0])
  fireEvent.click(screen.getAllByRole('button', { name: 'Snooze for 7 days' })[0])
  expect(screen.queryByLabelText('Select Focus')).toBeNull()
  fireEvent.click(screen.getByText('Hidden · 2'))
  fireEvent.click(screen.getAllByText('Restore')[0])
  fireEvent.click(screen.getByText('All · 2'))
  expect(screen.getByLabelText('Select Focus')).toBeTruthy()
})

it('shows evidence immediately and explains the category on hover and keyboard focus', () => {
  setup()
  const card = within(screen.getByRole('heading', { name: 'Focus' }).closest('article')!)
  expect(card.queryByText('More')).toBeNull()
  expect(card.getByRole('button', { name: 'Snooze for 7 days' }).title).toBe('snooze for 7 days')
  const label = card.getByText('Recent regression')
  expect(card.getByText(/-20.0%/).closest('details')).toBeNull()
  expect(card.queryByText(/Review your technique/)).toBeNull()
  fireEvent.mouseEnter(label.querySelector('svg')!)
  expect(card.getByRole('tooltip').textContent).toContain('Review your technique')
  fireEvent.mouseLeave(label)
  expect(card.queryByRole('tooltip')).toBeNull()
  fireEvent.focus(label)
  expect(label.getAttribute('aria-describedby')).toBe(card.getByRole('tooltip').id)
  fireEvent.keyDown(label, { key: 'Escape' })
  expect(card.queryByRole('tooltip')).toBeNull()
})

it('removes Hidden and returns to recommendations when the last hidden card is restored', () => {
  const result = setup()
  expect(screen.queryByRole('button', { name: /^Hidden/ })).toBeNull()
  fireEvent.click(screen.getAllByRole('button', { name: 'Dismiss' })[0])
  fireEvent.click(screen.getAllByRole('button', { name: 'Snooze for 7 days' })[0])
  fireEvent.click(screen.getByText('Hidden · 2'))
  fireEvent.click(screen.getAllByText('Restore')[0])
  expect(screen.getByText('Hidden · 1').getAttribute('aria-pressed')).toBe('true')
  fireEvent.click(screen.getByText('Restore'))
  expect(screen.queryByRole('button', { name: /^Hidden/ })).toBeNull()
  expect(screen.getByText('Recommended · 3').getAttribute('aria-pressed')).toBe('true')
  expect(result.current.hidden[0]).toEqual({})
})

it('leaves Hidden when its last snooze expires and stays on recommendations after another dismissal', () => {
  const result = setup()
  fireEvent.click(screen.getAllByRole('button', { name: 'Snooze for 7 days' })[0])
  fireEvent.click(screen.getByText('Hidden · 1'))
  const id = Object.keys(result.current.hidden[0])[0]
  act(() => result.current.hidden[1]({ [id]: 1 }))
  expect(screen.queryByRole('button', { name: /^Hidden/ })).toBeNull()
  fireEvent.click(screen.getAllByRole('button', { name: 'Dismiss' })[0])
  expect(screen.getByText('Recommended · 2').getAttribute('aria-pressed')).toBe('true')
})

it('updates the recalibration estimate when selecting another variant', () => {
  // The last play on November 23 leaves 58 full idle days before January 21.
  const history = Array.from({ length: 80 }, (_, i) => ({
    name: 'Tracking', date: '2025-11-' + (14 + Math.floor(i / 8)) + ' 12:00:00', score: 100,
  }))
  const older = history.map(run => ({ ...run, name: 'Tracking Hard', date: run.date.replace('2025-11', '2025-10') }))
  vi.mocked(useRatingRuns).mockReturnValue({ runs: [...history, ...older], error: null })
  setup()
  const card = within(screen.getByRole('heading', { name: 'Tracking' }).closest('article')!)
  expect(card.getByText(/Aim for 5 plays/).closest('details')).toBeNull()
  fireEvent.change(card.getByRole('combobox'), { target: { value: 'Tracking Hard' } })
  expect(card.getByText(/89 idle days · 24% confidence/).textContent).toContain('Aim for 8 plays')
  fireEvent.mouseEnter(card.getByText('Recalibrate'))
  expect(card.getByRole('tooltip').textContent).toContain('Check your current level after a break')
})

it('shows only starred benchmark badges for the selected scenario and tolerates partial data', async () => {
  benchmarks.data.mockReturnValue({ favorites: ['vt', 'viscose'], byId: {
    vt: { benchmarkName: 'Voltaic S5', abbreviation: 'VT', difficulties: [
      { difficultyName: 'Intermediate', kovaaksBenchmarkId: 1 }, { difficultyName: 'Advanced', kovaaksBenchmarkId: 2 },
    ] },
    other: { benchmarkName: 'Other', difficulties: [{ kovaaksBenchmarkId: 3 }] },
    viscose: { benchmarkName: 'Viscose Benchmarks S2', abbreviation: 'VS', difficulties: [{ difficultyName: 'Medium', kovaaksBenchmarkId: 4 }] },
  } })
  const progress = {
    ranks: [{ name: 'Jade', color: '#1ab' }],
    categories: [{ groups: [{ scenarios: [
      { name: 'Focus', score: 120, thresholds: [0, 100] },
      { name: 'Focus Easy', score: 50, thresholds: [0, 100] },
    ] }] }],
  }
  benchmarks.load.mockResolvedValueOnce({
    progresses: { 1: progress, 3: progress, 4: { ...progress, ranks: [{ name: 'Lavender' }] } },
    failures: { 2: 'offline' },
  })
  setup()
  const card = within(screen.getByRole('heading', { name: 'Focus' }).closest('article')!)
  const jade = await card.findByTitle('Voltaic S5 · Intermediate')
  expect(jade.textContent).toBe('Jade')
  expect(jade.style.color).toContain('color-mix')
  expect(card.getByTitle('Viscose Benchmarks S2 · Medium').textContent).toBe('Lavender')
  expect(card.queryByTitle(/Other/)).toBeNull()
  fireEvent.change(card.getByRole('combobox'), { target: { value: 'Focus Easy' } })
  expect(card.getByTitle('Voltaic S5 · Intermediate').textContent).toBe('Unranked')
  expect(card.getByRole('heading').textContent).toBe('Focus Easy')
  expect(screen.getByRole('heading', { name: 'Air' }).parentElement?.textContent).toBe('Air')
})

it('keeps a dismissed scenario hidden across visits and sibling plays until its next recorded play', () => {
  setup()
  fireEvent.click(screen.getAllByRole('button', { name: 'Dismiss' })[0])
  cleanup()
  const history = [...runs, { name: 'Focus Easy', date: '2026-01-21 10:00:00', score: 100 }]
  vi.mocked(useRatingRuns).mockReturnValue({ runs: history, error: null })
  const page = <MemoryRouter><TrainingInsightsPage /></MemoryRouter>
  const view = render(page)
  expect(screen.queryByLabelText('Select Focus')).toBeNull()
  fireEvent.click(screen.getByText('Build recommended menu'))
  fireEvent.click(screen.getByText('Preview menu'))
  expect(screen.queryByRole('option', { name: 'Focus' })).toBeNull()
  fireEvent.click(screen.getByText('Cancel'))
  fireEvent.click(screen.getByText('Hidden · 1'))
  expect(screen.getByText('Dismissed until played again')).toBeTruthy()
  vi.mocked(useRatingRuns).mockReturnValue({
    runs: [{ name: 'FOCUS', date: '2026-01-21 11:00:00', score: 85 }, ...history], error: null,
  })
  view.rerender(<MemoryRouter><TrainingInsightsPage /></MemoryRouter>)
  expect(screen.getByLabelText('Select Focus')).toBeTruthy()
  expect(screen.queryByText('Hidden · 1')).toBeNull()
})

it('hides every signal for the dismissed scenario and restores them together', () => {
  const steady = Array.from({ length: 64 }, (_, i) => ({
    name: 'Steady', date: '2026-01-' + (13 + Math.floor(i / 8)) + ' 12:00:00', score: i % 8 < 5 ? 100 : 125,
  }))
  vi.mocked(useRatingRuns).mockReturnValue({ runs: steady, error: null })
  setup()
  fireEvent.click(screen.getByText('All · 2'))
  fireEvent.click(screen.getAllByRole('button', { name: 'Dismiss' })[0])
  expect(screen.queryByLabelText('Select Steady')).toBeNull()
  fireEvent.click(screen.getByText('Hidden · 1'))
  fireEvent.click(screen.getByText('Restore'))
  fireEvent.click(screen.getByText('All · 2'))
  expect(screen.getAllByLabelText('Select Steady')).toHaveLength(2)
})

it('carries old family dismissals forward', () => {
  const result = setup()
  act(() => result.current.hidden[1]({ '["focus","regression"]': null }))
  expect(screen.queryByLabelText('Select Focus')).toBeNull()
  expect(screen.getByText('Hidden · 1')).toBeTruthy()
})

it('dismisses the chosen variant and updates recovery when that variant returns', () => {
  const history = ['Tracking', 'Tracking Hard'].flatMap(name =>
    Array.from({ length: 80 }, (_, i) => ({
      name, date: '2025-11-' + (14 + Math.floor(i / 8)) + ' 12:00:00', score: 100,
    })))
  vi.mocked(useRatingRuns).mockReturnValue({ runs: history, error: null })
  setup()
  fireEvent.change(screen.getByLabelText(/Practice/), { target: { value: 'Tracking Hard' } })
  fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
  expect(screen.getByLabelText('Select Tracking')).toBeTruthy()
  expect(screen.queryByRole('option', { name: /Tracking Hard/ })).toBeNull()
  fireEvent.click(screen.getByText('Hidden · 1'))
  expect(screen.getByRole('heading', { name: 'Tracking Hard' })).toBeTruthy()
  cleanup()
  const plays = [1, 2, 3].map(i => ({ name: 'Tracking Hard', date: '2026-01-21 10:00:0' + i, score: 100 }))
  vi.mocked(useRatingRuns).mockReturnValue({ runs: [...history, plays[0]], error: null })
  const view = render(<MemoryRouter><TrainingInsightsPage /></MemoryRouter>)
  expect(screen.getByLabelText('Select Tracking Hard')).toBeTruthy()
  expect(screen.getByText(/60% confidence/).textContent).toContain('Aim for 4 plays')
  vi.mocked(useRatingRuns).mockReturnValue({ runs: [...history, ...plays], error: null })
  view.rerender(<MemoryRouter><TrainingInsightsPage /></MemoryRouter>)
  expect(screen.getByText('Recommended · 0')).toBeTruthy()
  expect(screen.queryByText(/Aim for/)).toBeNull()
})
