// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { StoreProvider } from '../../hooks/useStore'
import { NOW, run } from '../../lib/analysis/testFixtures'
import { makeGoal } from '../../lib/trainer/tracker'
import { TrainerPage } from './index'

const api = vi.hoisted(() => ({
  getScenarioHistory: vi.fn(),
  getSettings: vi.fn(),
  saveScenarioNote: vi.fn(),
  getBenchmarks: async () => [],
  getFavoriteBenchmarks: async () => [],
  getAllBenchmarkProgresses: async () => ({ progresses: {}, failures: {} }),
  getScenarioPlayCounts: async () => ({}),
}))
vi.mock('../../lib/internal', () => api)
vi.mock('../../../wailsjs/runtime', () => ({ EventsOn: () => () => {} }))
afterEach(cleanup)

it('waits for saved scoring and applies corrections only to future targets', async () => {
  localStorage.setItem('trainer:thresholdTracker', JSON.stringify([
    { name: 'A', goals: [makeGoal('g1')] },
    { name: 'B', goals: [makeGoal('g1')] },
  ]))
  let receive!: (settings: unknown) => void
  api.getSettings.mockReturnValue(new Promise(resolve => { receive = resolve }))
  api.getScenarioHistory.mockImplementation(async (name: string) =>
    [60, 65, 70].map((duration, i) => run(1000 - duration, NOW - i * 120000, name, {
      Duration: duration + 5, 'Pause Duration': 5, 'Challenge Start': '11:59:00', 'Fight Time': 1,
    })),
  )
  await act(async () => {
    render(
      <MemoryRouter initialEntries={['/trainer']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <StoreProvider><TrainerPage /></StoreProvider>
      </MemoryRouter>,
    )
  })
  expect(screen.getByText('Personal best').nextElementSibling?.textContent).toBe('940')
  expect(screen.getByPlaceholderText('score')).toBeTruthy()
  for (const name of ['Select A', 'Select B']) {
    const card = screen.getByRole('button', { name })
    expect(card.textContent).toContain('Gauntlet')
    expect(card.textContent).toContain('Any No target yet 0 / 2')
  }
  await act(async () => receive({ scenarioNotes: { B: { formula: 'raw', notes: 'practice', sens: '20' } } }))
  expect(screen.getByDisplayValue('937')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Select B' }))
  expect(screen.queryByDisplayValue('937')).toBeNull()
  expect(screen.getByDisplayValue('893')).toBeTruthy()
  const select = screen.getByLabelText<HTMLSelectElement>('Scoring for B')
  expect(select.value).toBe('raw')
  expect(screen.getByText('Target preview · 95%').nextElementSibling?.textContent).toBe('893')
  await act(async () => { fireEvent.change(select, { target: { value: 'auto' } }) })
  expect(api.saveScenarioNote).toHaveBeenCalledWith('B', 'practice', '20', '')
  expect(select.selectedOptions[0].textContent).toContain('Gauntlet')
  expect(screen.getByText('Target preview · 95%').nextElementSibling?.textContent).toBe('937')
  expect(screen.getByDisplayValue('893')).toBeTruthy()
  fireEvent.click(screen.getByTitle('Add another goal for B'))
  expect(screen.getByDisplayValue('937')).toBeTruthy()
  expect(screen.getByDisplayValue('893')).toBeTruthy()
})
