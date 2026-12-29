// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { StoreProvider } from '../../hooks/useStore'
import { useThresholdTracker } from '../../hooks/useThresholdTracker'
import { useTrainingProgress } from '../../hooks/useTrainingProgress'
import { useUIState } from '../../hooks/useUIState'
import { makeGoal } from '../../lib/trainer/tracker'
import { run } from '../../lib/analysis/testFixtures'
import { AppLayout } from './AppLayout'
import { ReviewLayout } from './ReviewLayout'

const api = vi.hoisted(() => ({ getScenarioHistory: vi.fn(), LaunchScenario: vi.fn() }))
vi.mock('../../lib/internal', () => api)
vi.mock('../../../wailsjs/go/main/App', () => api)
vi.mock('../../hooks/useAppInitialization', () => ({ useAppInitialization: () => {} }))
vi.mock('../../../wailsjs/runtime', () => ({ EventsOn: () => () => {} }))

afterEach(cleanup)

function Training() {
  const { tracked, clearAll } = useThresholdTracker()
  const [, select] = useUIState('trainer:activeScenario', '')
  const { progresses } = useTrainingProgress(tracked, null)
  return <>
    <button onClick={() => select('Air')}>Choose Air</button>
    <button onClick={clearAll}>Clear</button>
    <span>{progresses[0]?.personalBest}</span>
  </>
}

it('shows Play only on Train and keeps progress and selection across navigation', async () => {
  const tracked = [
    { name: 'Pasu', goals: [makeGoal('1', { cm360: 20, required: 1, threshold: 900 }), makeGoal('2', { threshold: 850 })] },
    { name: 'Air', goals: [makeGoal('3', { cm360: 40, threshold: 1400 })] },
  ]
  localStorage.setItem('trainer:thresholdTracker', JSON.stringify(tracked))
  localStorage.setItem('trainer:activeMenu', JSON.stringify('Warmup'))
  api.getScenarioHistory.mockImplementation(async name => name === 'Pasu' ? [run(950, Date.now(), name, { 'cm/360': 20 })] : [])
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
  let dock = within(screen.getByRole('contentinfo'))
  expect(await dock.findByText('1/5 hits today')).toBeTruthy()
  expect(dock.getByText('Any sensitivity')).toBeTruthy()
  expect(dock.getByText('850')).toBeTruthy()
  expect(screen.getByText('950')).toBeTruthy()
  fireEvent.click(screen.getByText('Choose Air'))
  const visit = (name: string) => fireEvent.click(screen.getByRole('link', { name }))
  for (const page of ['Review', 'Scenarios', 'Benchmarks', 'Settings']) {
    visit(page)
    expect(screen.queryByRole('contentinfo')).toBeNull()
  }
  visit('Train')
  dock = within(screen.getByRole('contentinfo'))
  expect(dock.getByText('Play')).toBeTruthy()
  expect(dock.getByText('40 cm/360')).toBeTruthy()
  expect(dock.getByText('1,400')).toBeTruthy()
  api.LaunchScenario.mockRejectedValueOnce(new Error('Steam unavailable'))
  fireEvent.click(dock.getByRole('button', { name: /Play Air/ }))
  expect(api.LaunchScenario).toHaveBeenCalledWith('Air')
  expect((await dock.findByRole('alert')).textContent).toContain('Steam unavailable')
  fireEvent.click(dock.getByLabelText('Dismiss launch error'))
  visit('Review')
  expect(screen.getByText('Scenarios page')).toBeTruthy()
  visit('Train')
  expect(api.getScenarioHistory).toHaveBeenCalledTimes(2)
  fireEvent.click(screen.getByText('Clear'))
  expect(screen.queryByRole('contentinfo')).toBeNull()
  expect(localStorage.getItem('trainer:activeMenu')).toBe('""')
})
