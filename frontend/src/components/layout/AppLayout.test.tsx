// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { StoreProvider, useStore } from '../../hooks/useStore'
import { useThresholdTracker } from '../../hooks/useThresholdTracker'
import { TrainerPage } from '../../pages/Trainer'
import { makeGoal } from '../../lib/trainer/tracker'
import { run } from '../../lib/analysis/testFixtures'
import { AppLayout } from './AppLayout'
import { ReviewLayout } from './ReviewLayout'

const api = vi.hoisted(() => ({
  getScenarioHistory: vi.fn(), LaunchScenario: vi.fn(),
  getRecentScenarios: async () => [],
  getSettings: async () => ({ steamIdOverride: '76561198000000000', scenarioNotes: {} }),
  getFavoriteBenchmarks: async () => [],
  getBenchmarks: async () => [],
  getAllBenchmarkProgresses: async () => ({ progresses: {}, failures: {} }),
  getScenarioPlayCounts: async () => ({}),
}))
vi.mock('../../lib/internal', () => api)
vi.mock('../../../wailsjs/go/main/App', () => api)
vi.mock('../../../wailsjs/runtime', () => ({ EventsOn: () => () => {} }))

afterEach(cleanup)

function Training() {
  const { clearAll } = useThresholdTracker()
  const addScenario = useStore(s => s.addScenario)
  return <><TrainerPage /><button onClick={() => addScenario(run(950, Date.now(), 'Pasu', { 'cm/360': 20 }))}>Record play</button><button onClick={clearAll}>Clear</button></>
}

it('keeps live session progress and selection across navigation', async () => {
  const tracked = [
    { name: 'Pasu', goals: [makeGoal('1', { cm360: 20, required: 1, threshold: 900 }), makeGoal('2', { threshold: 850 })] },
    { name: 'Air', goals: [makeGoal('3', { cm360: 40, threshold: 1400 })] },
  ]
  localStorage.setItem('trainer:thresholdTracker', JSON.stringify(tracked))
  localStorage.setItem('trainer:activeMenu', JSON.stringify('Warmup'))
  api.getScenarioHistory.mockResolvedValue([])
  render(
    <MemoryRouter initialEntries={['/trainer']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <StoreProvider>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path="/trainer" element={<Training />} />
            <Route path="/settings" element="Settings page" />
            <Route path="/benchmarks" element="Ranks" />
            <Route element={<ReviewLayout />}>
              <Route path="/sessions" element="Sessions page" />
              <Route path="/scenarios" element="Scenarios page" />
            </Route>
          </Route>
        </Routes>
      </StoreProvider>
    </MemoryRouter>,
  )
  const card = () => within(screen.getByRole('article', { name: 'Active scenario' }))
  expect(screen.queryByRole('contentinfo')).toBeNull()
  fireEvent.click(await screen.findByRole('button', { name: 'Record play' }))
  expect(await card().findByTitle('950 · 20 cm/360 · new PB')).toBeTruthy()
  expect(card().getByRole('button', { name: /Play Pasu/ })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Select Air' }))
  expect(card().getByRole('button', { name: /Play Air/ })).toBeTruthy()
  const visit = (name: string) => fireEvent.click(screen.getByRole('link', { name }))
  for (const page of ['Review', 'Scenarios', 'Benchmarks', 'Settings']) {
    visit(page)
    expect(screen.queryByRole('button', { name: /Play Air/ })).toBeNull()
  }
  visit('Train')
  api.LaunchScenario.mockRejectedValueOnce(new Error('Steam unavailable'))
  fireEvent.click(card().getByRole('button', { name: /Play Air/ }))
  expect(api.LaunchScenario).toHaveBeenCalledWith('Air')
  expect((await card().findByRole('alert')).textContent).toContain('Steam unavailable')
  fireEvent.click(card().getByLabelText('Dismiss launch error'))
  visit('Review')
  expect(screen.getByText('Scenarios page')).toBeTruthy()
  visit('Train')
  expect(api.getScenarioHistory).toHaveBeenCalledTimes(2)
  fireEvent.click(screen.getByText('Clear'))
  expect(screen.queryByRole('contentinfo')).toBeNull()
  expect(screen.queryByRole('article', { name: 'Active scenario' })).toBeNull()
  expect(localStorage.getItem('trainer:activeMenu')).toBe('""')
})
