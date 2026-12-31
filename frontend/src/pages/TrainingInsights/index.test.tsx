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
  vi.mocked(useRatingRuns).mockReturnValue({ runs: [...runs,
    { name: 'Focus Easy', date: '2026-01-20 10:00:00', score: 100 },
    { name: 'Click', date: '2026-01-21 10:00:00', score: 100 },
  ], error: null })
})
afterEach(() => { cleanup(); vi.clearAllMocks() })

it('lets the user inspect evidence, pick a sibling and add to the active session without touching its plan', () => {
  const result = setup()
  const card = within(screen.getByText('Focus', { selector: 'h3' }).closest('article')!)
  fireEvent.click(card.getByText('Why this recommendation?'))
  expect(card.getByText(/-20.0%/)).toBeTruthy()
  fireEvent.change(card.getByRole('combobox'), { target: { value: 'Focus Easy' } })
  fireEvent.click(card.getByText('Play'))
  expect(play).toHaveBeenCalledWith('Focus Easy')
  expect(card.getByText('Inspect ↗').getAttribute('href')).toContain('Focus')
  fireEvent.click(card.getByText('Add to menu'))
  expect(card.getByRole<HTMLButtonElement>('button', { name: 'In menu' }).disabled).toBe(true)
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
  fireEvent.click(screen.getAllByText('Dismiss')[0])
  fireEvent.click(screen.getAllByText('Snooze 7 days')[0])
  expect(screen.queryByLabelText('Select Focus')).toBeNull()
  fireEvent.click(screen.getByText('Hidden · 2'))
  fireEvent.click(screen.getAllByText('Restore')[0])
  fireEvent.click(screen.getByText('All · 2'))
  expect(screen.getByLabelText('Select Focus')).toBeTruthy()
})
