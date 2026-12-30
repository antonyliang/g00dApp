// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { RatingRun } from '../lib/analysis/aimRating'
import { useRatingRuns } from './useRatingRuns'

const api = vi.hoisted(() => ({ getRatingRuns: vi.fn() }))
const events = vi.hoisted(() => new Map<string, () => void>())
vi.mock('../lib/internal', () => api)
vi.mock('../../wailsjs/runtime', () => ({
  EventsOn: (name: string, handler: () => void) => {
    events.set(name, handler)
    return () => { events.delete(name) }
  },
}))

beforeEach(() => {
  vi.useFakeTimers()
  api.getRatingRuns.mockReset()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

it('ignores a response from the old folder and batches imported runs', async () => {
  let finish!: (runs: RatingRun[]) => void
  const imported = [{ name: 'A', date: '2026-01-31 10:00:00', score: 99 }]
  api.getRatingRuns.mockReturnValueOnce(new Promise<RatingRun[]>(resolve => { finish = resolve }))
    .mockResolvedValue(imported)
  const { result, unmount } = renderHook(useRatingRuns)
  await act(async () => {
    events.get('watcher:started')!()
    for (let i = 0; i < 30; i++) events.get('scenario:added')!()
    finish([])
  })
  expect(result.current.runs).toBeNull()
  await act(async () => { await vi.runOnlyPendingTimersAsync() })
  expect(api.getRatingRuns).toHaveBeenCalledTimes(2)
  expect(result.current.runs).toEqual(imported)
  unmount()
  expect(events.size).toBe(0)
})

it('distinguishes failed reads from empty history and retries after a new run', async () => {
  api.getRatingRuns.mockRejectedValueOnce('folder unavailable').mockResolvedValue([])
  const { result } = renderHook(useRatingRuns)
  await act(async () => {})
  expect(result.current).toEqual({ runs: null, error: 'folder unavailable' })
  await act(async () => {
    events.get('scenario:added')!()
    await vi.runOnlyPendingTimersAsync()
  })
  expect(result.current).toEqual({ runs: [], error: null })
})
