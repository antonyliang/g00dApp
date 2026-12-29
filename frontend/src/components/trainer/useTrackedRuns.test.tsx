// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { StoreProvider, useStore } from '../../hooks/useStore'
import { NOW, run } from '../../lib/analysis/testFixtures'
import { useTrackedRuns } from './useTrackedRuns'

const api = vi.hoisted(() => ({ getScenarioHistory: vi.fn() }))
const events = vi.hoisted(() => new Map<string, () => void>())
vi.mock('../../lib/internal', () => api)
vi.mock('../../../wailsjs/runtime', () => ({
  EventsOn: (name: string, handler: () => void) => {
    events.set(name, handler)
    return () => { events.delete(name) }
  },
}))

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { cleanup(); vi.useRealTimers() })

it('refreshes a goal kept under the benchmark name when runs arrive under the local name', async () => {
  const local = '✦ ADAD Trance'
  api.getScenarioHistory.mockResolvedValue([run(900, NOW - 60_000, local)])
  const { result } = renderHook(() => ({ runs: useTrackedRuns(['ADAD Trance']), store: useStore(s => s) }), { wrapper: StoreProvider })
  const scores = () => result.current.runs.get('ADAD Trance')?.map(r => r.score)
  await act(async () => {})
  expect(scores()).toEqual([900])

  const landed = run(950, NOW, local)
  act(() => result.current.store.addScenario(landed))
  expect(scores()).toEqual([900, 950])

  api.getScenarioHistory.mockResolvedValue([landed, run(900, NOW - 60_000, local), run(800, NOW - 120_000, local)])
  await act(async () => { events.get('scenario:added')!(); await vi.runOnlyPendingTimersAsync() })
  expect(api.getScenarioHistory).toHaveBeenLastCalledWith('ADAD Trance')
  expect(scores()).toEqual([950, 900, 800])
})

it('does not infer a fixed duration from the fallback 60 seconds', async () => {
  api.getScenarioHistory.mockResolvedValue([run(1100, NOW, 'A', { Duration: 60, 'Fight Time': 2 })])
  const { result } = renderHook(() => useTrackedRuns(['A']), { wrapper: StoreProvider })
  await act(async () => {})
  expect(result.current.get('A')).toHaveLength(1)
  expect(result.current.get('A')![0].seconds).toBeUndefined()
})

it('never treats the recent store as complete history after a load failure', async () => {
  api.getScenarioHistory.mockRejectedValue(new Error('offline'))
  const { result } = renderHook(() => ({ runs: useTrackedRuns(['A']), store: useStore(s => s) }), { wrapper: StoreProvider })
  await act(async () => result.current.store.addScenario(run(100, NOW, 'A')))
  expect(result.current.runs.has('A')).toBe(false)
})

it('discards the previous stats directory and refetches the same menu on watcher restart', async () => {
  api.getScenarioHistory.mockResolvedValueOnce([run(900)]).mockResolvedValueOnce([run(400)])
  const { result } = renderHook(() => useTrackedRuns(['A']), { wrapper: StoreProvider })
  await act(async () => {})
  expect(result.current.get('A')?.[0].score).toBe(900)
  act(() => events.get('watcher:started')!())
  expect(result.current.has('A')).toBe(false)
  await act(async () => { await vi.advanceTimersByTimeAsync(400) })
  expect(result.current.get('A')?.[0].score).toBe(400)
})
