// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { BENCHMARK_CATALOG_UPDATED_EVENT } from '../../../lib/benchmarks/catalog'
import type { CatalogStatus } from '../../../types/ipc'
import { SettingsBenchmarkCatalog } from './SettingsBenchmarkCatalog'

const api = vi.hoisted(() => ({
  getBenchmarkCatalogStatus: vi.fn(),
  syncBenchmarkCatalog: vi.fn(),
  resetBenchmarkCatalog: vi.fn(),
}))
vi.mock('../../../lib/internal', () => api)
const on = vi.hoisted(() => vi.fn())
vi.mock('../../../../wailsjs/runtime', () => ({ EventsOn: on }))

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
})

it('shows a startup sync that completes while Settings is open and still supports manual sync', async () => {
  let finishInitial!: (status: CatalogStatus) => void
  api.getBenchmarkCatalogStatus
    .mockReturnValueOnce(new Promise<CatalogStatus>(resolve => { finishInitial = resolve }))
    .mockResolvedValue({ source: 'evxl', syncedAt: '2026-10-24T12:00:00Z', count: 15 })
  const unsubscribe = vi.fn()
  on.mockReturnValue(unsubscribe)
  const view = render(<SettingsBenchmarkCatalog />)
  expect(on).toHaveBeenCalledWith(BENCHMARK_CATALOG_UPDATED_EVENT, expect.any(Function))
  await act(async () => { on.mock.calls[0][1]() })
  await act(async () => { finishInitial({ source: 'built-in', syncedAt: '', count: 12 }) })
  expect(screen.getByText(/Synced from evxl.app .*15 benchmarks/)).toBeTruthy()
  expect(api.syncBenchmarkCatalog).not.toHaveBeenCalled()

  api.syncBenchmarkCatalog.mockResolvedValue({ added: [], changed: [], removed: [] })
  fireEvent.click(screen.getByRole('button', { name: 'Sync now' }))
  expect(await screen.findByText('Already up to date.')).toBeTruthy()
  expect(api.syncBenchmarkCatalog).toHaveBeenCalledTimes(1)
  view.unmount()
  expect(unsubscribe).toHaveBeenCalled()
})
