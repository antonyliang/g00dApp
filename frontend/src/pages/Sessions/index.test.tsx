// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useEffect, type ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { SessionsPage } from './index'
import { StoreProvider, useStore } from '../../hooks/useStore'
import { groupSessions, orderedScenarios } from '../../lib/sessions'
import type { Session } from '../../types/domain'
import type { ScenarioRecord } from '../../types/ipc'

// Supply a desktop width because jsdom does not measure layout.
vi.mock('react-virtualized', async importOriginal => ({
  ...await importOriginal<typeof import('react-virtualized')>(),
  AutoSizer: ({ children }: { children: (size: { width: number }) => ReactNode }) => children({ width: 960 }),
}))
vi.mock('./tabs/Overview', () => ({ OverviewTab: ({ session }: { session: Session }) => <output data-testid="selected-session">{session.id}</output> }))
vi.mock('./tabs/ProgressAll', () => ({ ProgressAllTab: () => null }))

const run = (date: string, start: string, filePath: string): ScenarioRecord => ({ filePath, fileName: filePath, stats: { Scenario: filePath, Score: 10, 'Date Played': date, 'Challenge Start': start, Duration: 60 }, events: [] })
const latest = run('2026-10-24T12:00:00Z', '11:59:00', 'latest')
const older = run('2026-10-24T10:00:00Z', '09:59:00', 'older')
const groups = groupSessions(orderedScenarios([latest, older]), 30)
const latestId = groups[0].id, olderId = groups[1].id
let addScenario: (item: ScenarioRecord) => void
const Seed = () => {
  const setScenarios = useStore(state => state.setScenarios)
  addScenario = useStore(state => state.addScenario)
  useEffect(() => {
    setScenarios([latest, older])
  }, [setScenarios])
  return null
}
beforeEach(() => { vi.resetAllMocks(); localStorage.clear() })
afterEach(cleanup)

// Page state is shared per route for the life of the module, so each test uses its own.
const renderAt = (path: string) => render(<MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><StoreProvider><Seed /><SessionsPage /></StoreProvider></MemoryRouter>)
const selected = () => screen.getByTestId('selected-session').textContent
const pickOldest = async () => {
  const rows = await within(screen.getByRole('navigation')).findAllByRole('button')
  fireEvent.click(rows[rows.length - 1])
}
const newSessionRun = run('2026-10-24T14:00:00Z', '13:59:00', 'incoming')

it('follows the newest session until an older one is picked, and again once the newest is picked', async () => {
  renderAt('/follow')
  await waitFor(() => expect(selected()).toContain(latestId))
  act(() => addScenario(newSessionRun))
  expect(selected()).toContain(`sess-${Date.parse('2026-10-24T13:59:00Z')}`)

  await pickOldest()
  act(() => addScenario(run('2026-10-24T16:00:00Z', '15:59:00', 'later')))
  expect(selected()).toContain(olderId)

  fireEvent.click(within(screen.getByRole('navigation')).getAllByRole('button')[0])
  act(() => addScenario(run('2026-10-24T18:00:00Z', '17:59:00', 'latest of all')))
  expect(selected()).toContain(`sess-${Date.parse('2026-10-24T17:59:00Z')}`)
})

it('keeps the pick across page changes but not across restarts', async () => {
  const view = renderAt('/remount')
  await pickOldest()
  view.unmount()
  renderAt('/remount')
  await waitFor(() => expect(selected()).toContain(olderId))
  expect(JSON.stringify({ ...localStorage })).not.toContain(olderId)
})

it('searches sessions directly without interrupting the selected session', async () => {
  renderAt('/search')
  await waitFor(() => expect(selected()).toContain(latestId))
  const results = within(screen.getByRole('navigation'))
  expect(results.getAllByRole('button')[0].getAttribute('aria-pressed')).toBe('true')
  fireEvent.change(screen.getByRole('textbox', { name: 'Search sessions' }), { target: { value: 'older' } })
  expect(selected()).toContain(latestId)
  fireEvent.click(results.getByRole('button'))
  expect(selected()).toContain(olderId)
})
