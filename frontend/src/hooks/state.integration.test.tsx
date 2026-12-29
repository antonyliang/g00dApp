// @vitest-environment jsdom
import { act, cleanup, render, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import type { Benchmark, BenchmarkProgress, ScenarioRecord } from '../types/ipc'
import { NOW, run } from '../lib/analysis/testFixtures'
import { StoreProvider, useStore } from './useStore'
import { useUIState } from './useUIState'
import { clearScenarioHistory, useScenarioHistory } from './useScenarioHistory'
import { useAppInitialization } from './useAppInitialization'
import { useOpenedBenchmarkProgress } from './useOpenedBenchmarkProgress'
import { useThresholdTracker } from './useThresholdTracker'
import { useNow } from './useNow'

const api = vi.hoisted(() => ({
  getRecentScenarios: vi.fn(), getSettings: vi.fn(),
  getScenarioHistory: vi.fn(), getBenchmarks: vi.fn(), getBenchmarkProgress: vi.fn(),
  events: new Map<string, Set<(value: any) => void>>(),
}))
vi.mock('../lib/internal', () => api)
vi.mock('../../wailsjs/runtime', () => ({
  EventsOn: (name: string, listener: (value: any) => void) => {
    const listeners = api.events.get(name) ?? new Set()
    listeners.add(listener)
    api.events.set(name, listeners)
    return () => { listeners.delete(listener); if (!listeners.size) api.events.delete(name) }
  },
}))

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: Error) => void
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}
const wrapper = ({ children }: { children: ReactNode }) => <StoreProvider>{children}</StoreProvider>
const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve() })
const emit = (name: string, value?: unknown) => act(() => { [...(api.events.get(name) ?? [])].forEach(listener => listener(value)) })
let keySequence = 0
const key = () => `integration-state-${++keySequence}`
function benchmark(name = 'A', id = 1): Benchmark {
  return { benchmarkName: name, abbreviation: 'T', color: '', rankCalculation: '', spreadsheetURL: '', difficulties: [{ difficultyName: 'D', kovaaksBenchmarkId: id, sharecode: '' }] }
}
function progress(score: number): BenchmarkProgress {
  return { overallRank: 0, benchmarkProgress: score, ranks: [], categories: [] }
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  vi.resetAllMocks()
  api.events.clear()
  localStorage.clear()
  clearScenarioHistory()
  api.getRecentScenarios.mockResolvedValue([])
  api.getSettings.mockResolvedValue({ sessionGapMinutes: 30 })
  api.getScenarioHistory.mockResolvedValue([])
  api.getBenchmarks.mockResolvedValue([])
  api.getBenchmarkProgress.mockResolvedValue(progress(0))
})
afterEach(() => {
  cleanup()
  clearScenarioHistory()
  api.events.clear()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('session store shell', () => {
  it('expires without new data, extends for a new run, and removes its deadline on unmount', () => {
    const { result, unmount } = renderHook(() => useStore(state => state), { wrapper })
    act(() => result.current.setScenarios([run(10)]))
    expect(result.current.isInSession).toBe(true)
    act(() => vi.advanceTimersByTime(19 * 60000))
    expect(result.current.isInSession).toBe(true)
    act(() => result.current.addScenario(run(20, Date.now())))
    act(() => vi.advanceTimersByTime(2 * 60000))
    expect(result.current.isInSession).toBe(true)
    act(() => vi.advanceTimersByTime(18 * 60000))
    expect(result.current.isInSession).toBe(false)
    act(() => result.current.addScenario(run(30, Date.now())))
    expect(vi.getTimerCount()).toBeGreaterThan(0)
    unmount()
    expect(vi.getTimerCount()).toBe(0)
  })
  it('reevaluates gap changes and restores activity on a focus after sleeping', () => {
    const { result } = renderHook(() => useStore(state => state), { wrapper })
    act(() => result.current.setScenarios([run(10)]))
    act(() => vi.advanceTimersByTime(20 * 60000))
    act(() => result.current.setSessionGap(10))
    expect(result.current.isInSession).toBe(false)
    act(() => result.current.setSessionGap(30))
    expect(result.current.isInSession).toBe(true)
    vi.setSystemTime(NOW + 31 * 60000)
    act(() => window.dispatchEvent(new Event('focus')))
    expect(result.current.isInSession).toBe(false)
  })
  it('rearms deadlines longer than the browser timer limit and after clock rollback', () => {
    const { result } = renderHook(() => useStore(state => state), { wrapper })
    act(() => result.current.setScenarios([run(10)]))
    act(() => result.current.setSessionGap(60_000))
    act(() => vi.advanceTimersByTime(2_147_483_647))
    expect(result.current.isInSession).toBe(true)
    expect(vi.getTimerCount()).toBe(1)
    act(() => vi.advanceTimersByTime(60_000 * 60_000 - 2_147_483_647))
    expect(result.current.isInSession).toBe(false)
    act(() => result.current.setSessionGap(30))
    vi.setSystemTime(NOW - 60_000)
    act(() => window.dispatchEvent(new Event('focus')))
    expect(result.current.isInSession).toBe(false)
    act(() => vi.advanceTimersByTime(60_000))
    expect(result.current.isInSession).toBe(true)
    act(() => vi.advanceTimersByTime(30 * 60_000))
    expect(result.current.isInSession).toBe(false)
  })
})

describe('shared persisted UI state', () => {
  it('synchronizes consumers and skips same-reference persistence and renders', () => {
    const sharedKey = key()
    let renders = 0
    const { result } = renderHook(() => {
      renders++
      return { first: useUIState(sharedKey, { value: 1 }), second: useUIState(sharedKey, { value: 9 }) }
    })
    const write = vi.spyOn(Storage.prototype, 'setItem')
    const before = renders
    act(() => result.current.first[1](previous => previous))
    expect(write).not.toHaveBeenCalled()
    expect(renders).toBe(before)
    act(() => result.current.first[1]({ value: 2 }))
    expect(result.current.first[0]).toEqual({ value: 2 })
    expect(result.current.second[0]).toBe(result.current.first[0])
    expect(write).toHaveBeenCalledTimes(1)
    expect(localStorage.getItem(sharedKey)).toBe('{"value":2}')
  })
  it('keeps in-memory consumers synchronized when storage writes fail', () => {
    const sharedKey = key()
    const { result } = renderHook(() => [useUIState(sharedKey, 1), useUIState(sharedKey, 1)] as const)
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota') })
    act(() => result.current[0][1](2))
    expect(result.current.map(([value]) => value)).toEqual([2, 2])
  })
  it('rebinds when the key changes and restores persisted values without crossing keys', () => {
    const first = key(), second = key()
    localStorage.setItem(first, '4')
    localStorage.setItem(second, '8')
    const { result, rerender } = renderHook(({ stateKey }) => useUIState(stateKey, 0), { initialProps: { stateKey: first } })
    expect(result.current[0]).toBe(4)
    rerender({ stateKey: second })
    expect(result.current[0]).toBe(8)
    act(() => result.current[1](9))
    expect(localStorage.getItem(first)).toBe('4')
    expect(localStorage.getItem(second)).toBe('9')
    rerender({ stateKey: first })
    expect(result.current[0]).toBe(4)
  })
  it('falls back from malformed storage and keeps unkeyed instances isolated', () => {
    const bad = key(); localStorage.setItem(bad, 'not JSON')
    const { result } = renderHook(() => ({ bad: useUIState(bad, 3), a: useUIState<number>(null, 1), b: useUIState<number>(null, 1) }))
    expect(result.current.bad[0]).toBe(3)
    act(() => result.current.a[1](2))
    expect(result.current.a[0]).toBe(2)
    expect(result.current.b[0]).toBe(1)
  })
})

describe('initial snapshot and live event ordering', () => {
  it('merges a delayed initial snapshot with live additions and preserves updated records', async () => {
    const pending = deferred<ScenarioRecord[]>()
    api.getRecentScenarios.mockReturnValueOnce(pending.promise)
    const { result } = renderHook(() => { useAppInitialization(); return useStore(state => state) }, { wrapper })
    const old = run(10); old.filePath = 'same'
    const fresh = { ...old, stats: { ...old.stats, Score: 20 } }
    const added = run(30, NOW + 60000)
    emit('scenario:updated', fresh)
    emit('scenario:added', added)
    await act(async () => { pending.resolve([old, run(5, NOW - 60000)]); await pending.promise })
    expect(result.current.scenarios.map(record => record.stats.Score)).toEqual([30, 20, 5])
    expect(result.current.newScenarios).toBe(1)
  })
  it('does not publish delayed settings after its initializer unmounts', async () => {
    const pending = deferred<{ sessionGapMinutes: number }>()
    api.getSettings.mockReturnValueOnce(pending.promise)
    let currentGap = 0
    const Reader = () => { currentGap = useStore(state => state.sessionGapMinutes); return null }
    const Initializer = () => { useAppInitialization(); return null }
    const view = render(<StoreProvider><Initializer /><Reader /></StoreProvider>)
    view.rerender(<StoreProvider><Reader /></StoreProvider>)
    await act(async () => { pending.resolve({ sessionGapMinutes: 5 }); await pending.promise })
    expect(currentGap).toBe(20)
  })
  it('rejects a pre-restart snapshot and unregisters all subscriptions on unmount', async () => {
    const pending = deferred<ScenarioRecord[]>()
    api.getRecentScenarios.mockReturnValueOnce(pending.promise)
    const { result, unmount } = renderHook(() => { useAppInitialization(); return useStore(state => state) }, { wrapper })
    emit('scenario:added', run(1))
    emit('watcher:started')
    emit('scenario:added', run(2, NOW + 60000))
    await act(async () => { pending.resolve([run(999)]); await pending.promise })
    expect(result.current.scenarios.map(record => record.stats.Score)).toEqual([2])
    expect(result.current.newScenarios).toBe(1)
    unmount()
    expect(api.events.size).toBe(0)
  })
})

describe('history selection and request generations', () => {
  it('uses B fallback during loading and after failure instead of returning previous A records', async () => {
    const a = deferred<ScenarioRecord[]>(), b = deferred<ScenarioRecord[]>()
    api.getScenarioHistory.mockImplementation((name: string) => name === 'A' ? a.promise : b.promise)
    const { result, rerender } = renderHook(({ name }) => useScenarioHistory(name, [run(0, NOW, name)]), { initialProps: { name: 'A' } })
    await act(async () => { a.resolve([run(10)]); await a.promise })
    expect(result.current.records[0].stats.Score).toBe(10)
    rerender({ name: 'B' })
    expect(result.current.loading).toBe(true)
    expect(result.current.records[0].stats.Scenario).toBe('B')
    await act(async () => { b.reject(new Error('offline')); await b.promise.catch(() => {}) })
    expect(result.current.loading).toBe(false)
    expect(result.current.records[0].stats.Scenario).toBe('B')
    expect(result.current.error).toContain('offline')
  })
  it('invalidates A while B is selected and refetches A when revisited', async () => {
    const a = deferred<ScenarioRecord[]>(), b = deferred<ScenarioRecord[]>(), freshA = deferred<ScenarioRecord[]>()
    api.getScenarioHistory.mockReturnValueOnce(a.promise).mockReturnValueOnce(b.promise).mockReturnValueOnce(freshA.promise)
    const { result, rerender } = renderHook(({ name }) => { useAppInitialization(); return useScenarioHistory(name, [run(0, NOW, name)]) }, { initialProps: { name: 'A' }, wrapper })
    await act(async () => { a.resolve([run(10)]); await a.promise })
    rerender({ name: 'B' })
    emit('scenario:added', run(20))
    rerender({ name: 'A' })
    expect(api.getScenarioHistory.mock.calls.filter(([name]) => name === 'A')).toHaveLength(2)
    expect(result.current.records[0].stats.Score).toBe(0)
    await act(async () => { freshA.resolve([run(20), run(10)]); await freshA.promise })
    expect(result.current.records.map(record => record.stats.Score)).toEqual([20, 10])
  })
  it('refreshes a history opened under the benchmark name when a run lands under the local name', async () => {
    const local = '✦ ADAD Trance'
    api.getScenarioHistory.mockResolvedValueOnce([run(10, NOW, local)]).mockResolvedValueOnce([run(20, NOW, local), run(10, NOW, local)])
    const { result } = renderHook(() => { useAppInitialization(); return useScenarioHistory('ADAD Trance') }, { wrapper })
    await flush()
    expect(result.current.records.map(record => record.stats.Scenario)).toEqual(['ADAD Trance'])
    emit('scenario:added', run(20, NOW, local))
    await flush()
    expect(result.current.records.map(record => record.stats.Score)).toEqual([20, 10])
  })
  it('rejects reverse forced-request responses in both visible state and the remounted cache', async () => {
    const old = deferred<ScenarioRecord[]>(), middle = deferred<ScenarioRecord[]>(), fresh = deferred<ScenarioRecord[]>()
    api.getScenarioHistory.mockReturnValueOnce(old.promise).mockReturnValueOnce(middle.promise).mockReturnValueOnce(fresh.promise)
    const view = renderHook(() => { useAppInitialization(); return useScenarioHistory('A') }, { wrapper })
    emit('scenario:added', run(20))
    emit('scenario:updated', run(30))
    await act(async () => { fresh.resolve([run(30)]); await fresh.promise })
    await act(async () => { middle.resolve([run(20)]); old.resolve([run(10)]); await old.promise })
    expect(view.result.current.records[0].stats.Score).toBe(30)
    view.unmount()
    const remount = renderHook(() => useScenarioHistory('A'))
    expect(remount.result.current.records[0].stats.Score).toBe(30)
    expect(api.getScenarioHistory).toHaveBeenCalledTimes(3)
  })
  it('rejects old-directory results after reset and unsubscribes on unmount', async () => {
    const old = deferred<ScenarioRecord[]>(), fresh = deferred<ScenarioRecord[]>()
    api.getScenarioHistory.mockReturnValueOnce(old.promise).mockReturnValueOnce(fresh.promise)
    const { result, unmount } = renderHook(() => { useAppInitialization(); return useScenarioHistory('A', [run(0)]) }, { wrapper })
    emit('watcher:started')
    await act(async () => { old.resolve([run(999)]); await old.promise })
    expect(result.current.records[0].stats.Score).toBe(0)
    await act(async () => { fresh.resolve([run(10)]); await fresh.promise })
    expect(result.current.records[0].stats.Score).toBe(10)
    unmount()
    const requests = api.getScenarioHistory.mock.calls.length
    act(() => clearScenarioHistory())
    expect(api.getScenarioHistory).toHaveBeenCalledTimes(requests)
    expect(api.events.size).toBe(0)
  })
  it('retries a previously failed history when the scenario is opened again', async () => {
    api.getScenarioHistory.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([run(42)])
    const first = renderHook(() => useScenarioHistory('A'))
    await flush()
    expect(first.result.current.error).toContain('offline')
    first.unmount()
    const second = renderHook(() => useScenarioHistory('A'))
    await flush()
    expect(second.result.current.records[0].stats.Score).toBe(42)
    expect(api.getScenarioHistory).toHaveBeenCalledTimes(2)
  })
})

describe('opened benchmark states', () => {
  it('settles idle, unknown catalog IDs, and catalog failures without indefinite loading', async () => {
    const { result, rerender } = renderHook(({ id }: { id: string | null }) => useOpenedBenchmarkProgress({ id }), { initialProps: { id: null as string | null } })
    expect(result.current).toMatchObject({ bench: null, progress: null, loading: false, error: null })
    expect(api.getBenchmarks).not.toHaveBeenCalled()
    rerender({ id: 'unknown' })
    await flush()
    expect(result.current.loading).toBe(false)
    expect(result.current.error).toContain('no longer in the catalog')
    api.getBenchmarks.mockRejectedValueOnce(new Error('catalog unavailable'))
    rerender({ id: 'failure' })
    await flush()
    expect(result.current).toMatchObject({ loading: false, progress: null, error: 'catalog unavailable' })
  })
  it.each([{ difficulties: [] }, { difficulties: [{ difficultyName: 'invalid', kovaaksBenchmarkId: 0, sharecode: '' }] }])('settles unusable difficulty lists $difficulties', async ({ difficulties }) => {
    const bench = { ...benchmark(), difficulties }
    const { result } = renderHook(() => useOpenedBenchmarkProgress({ bench }))
    await flush()
    expect(result.current.loading).toBe(false)
    expect(result.current.error).toContain('No valid benchmark difficulty')
    expect(api.getBenchmarkProgress).not.toHaveBeenCalled()
  })
  it('ignores a catalog lookup for an older selection', async () => {
    const old = deferred<Benchmark[]>(), fresh = deferred<Benchmark[]>()
    api.getBenchmarks.mockReturnValueOnce(old.promise).mockReturnValueOnce(fresh.promise)
    const { result, rerender } = renderHook(({ id }) => useOpenedBenchmarkProgress({ id }), { initialProps: { id: 'T-A' } })
    rerender({ id: 'T-B' })
    await act(async () => { fresh.resolve([benchmark('B', 2)]); await fresh.promise })
    await flush()
    await act(async () => { old.resolve([benchmark('A', 1)]); await old.promise })
    expect(result.current.bench?.benchmarkName).toBe('B')
    expect(api.getBenchmarkProgress).toHaveBeenCalledWith(2)
    expect(api.getBenchmarkProgress).not.toHaveBeenCalledWith(1)
  })
  it('ignores progress for an older selection and removes its subscriptions', async () => {
    const old = deferred<BenchmarkProgress>(), fresh = deferred<BenchmarkProgress>()
    api.getBenchmarkProgress.mockReturnValueOnce(old.promise).mockReturnValueOnce(fresh.promise)
    const a = benchmark('A', 1), b = benchmark('B', 2)
    const { result, rerender, unmount } = renderHook(({ bench }) => useOpenedBenchmarkProgress({ bench }), { initialProps: { bench: a } })
    rerender({ bench: b })
    await act(async () => { fresh.resolve(progress(20)); await fresh.promise })
    await act(async () => { old.resolve(progress(10)); await old.promise })
    expect(result.current.bench?.benchmarkName).toBe('B')
    expect(result.current.progress?.benchmarkProgress).toBe(20)
    emit('benchmark:progress:1', progress(999))
    expect(result.current.progress?.benchmarkProgress).toBe(20)
    unmount()
    expect(api.events.size).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
  })
  it('lets a fresh background event win over an older pending snapshot', async () => {
    const old = deferred<BenchmarkProgress>()
    api.getBenchmarkProgress.mockReturnValueOnce(old.promise)
    const bench = benchmark()
    const { result } = renderHook(() => useOpenedBenchmarkProgress({ bench }))
    emit('benchmark:progress:1', progress(50))
    expect(result.current.progress?.benchmarkProgress).toBe(50)
    expect(result.current.loading).toBe(false)
    await act(async () => { old.resolve(progress(10)); await old.promise })
    expect(result.current.progress?.benchmarkProgress).toBe(50)
  })
  it('debounces live refresh, ignores its obsolete snapshot and preserves fresh progress on failure', async () => {
    const old = deferred<BenchmarkProgress>()
    api.getBenchmarkProgress.mockReturnValueOnce(old.promise).mockRejectedValueOnce(new Error('offline'))
    const bench = benchmark()
    const { result } = renderHook(() => useOpenedBenchmarkProgress({ bench }))
    emit('benchmark:progress:1', progress(50))
    emit('scenario:added', run(1))
    emit('scenario:updated', run(2))
    await act(async () => { old.resolve(progress(10)); await old.promise })
    expect(result.current.progress?.benchmarkProgress).toBe(50)
    act(() => vi.advanceTimersByTime(700))
    await flush()
    expect(api.getBenchmarkProgress).toHaveBeenCalledTimes(2)
    expect(result.current).toMatchObject({ loading: false, error: 'offline' })
    expect(result.current.progress?.benchmarkProgress).toBe(50)
  })
})

describe('trainer and clock integration', () => {
  it('shares tracker updates across consumers and restores them after remount', () => {
    const first = renderHook(() => [useThresholdTracker(), useThresholdTracker()] as const)
    act(() => first.result.current[0].clearAll())
    act(() => first.result.current[0].track('Practice A'))
    expect(first.result.current[1].tracked.map(value => value.name)).toEqual(['Practice A'])
    act(() => first.result.current[1].updateGoalFor('Practice A', 'g1', { threshold: 100, required: 3 }))
    expect(first.result.current[0].tracked[0].goals[0]).toMatchObject({ threshold: 100, required: 3 })
    const persisted = localStorage.getItem('trainer:thresholdTracker')
    first.unmount()
    const second = renderHook(() => useThresholdTracker())
    expect(second.result.current.tracked[0].goals[0]).toMatchObject({ threshold: 100, required: 3 })
    expect(JSON.parse(persisted!)[0].name).toBe('Practice A')
    act(() => second.result.current.clearAll())
  })
  it('ticks on its interval, refreshes on focus and clears its timer on unmount', () => {
    const { result, unmount } = renderHook(() => useNow(1000))
    expect(result.current).toBe(NOW)
    act(() => vi.advanceTimersByTime(1000))
    expect(result.current).toBe(NOW + 1000)
    vi.setSystemTime(NOW + 5000)
    act(() => window.dispatchEvent(new Event('focus')))
    expect(result.current).toBe(NOW + 5000)
    unmount()
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('unpersisted UI state', () => {
  it('is shared between components but not written to storage', () => {
    const name = key()
    const first = renderHook(() => useUIState<string | null>(name, null, { persist: false }))
    const second = renderHook(() => useUIState<string | null>(name, null, { persist: false }))
    act(() => first.result.current[1]('picked'))
    expect(second.result.current[0]).toBe('picked')
    expect(localStorage.getItem(name)).toBeNull()
  })
})
