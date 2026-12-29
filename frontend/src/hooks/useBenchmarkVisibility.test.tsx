// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useBenchmarkVisibilitySettings, visibilityKeyPrefix } from './useBenchmarkVisibility'

describe('visibilityKeyPrefix', () => {
  it('keys a benchmark by its id, and falls back to the page-wide prefix', () => {
    expect(visibilityKeyPrefix(1234)).toBe('bench:visibility:1234')
    expect(visibilityKeyPrefix(undefined)).toBe('bench:visibility')
  })
})

describe('useBenchmarkVisibilitySettings', () => {
  it('keeps each benchmark\'s rank columns and auto-hide to itself', () => {
    const { result, rerender } = renderHook(
      ({ id }: { id: number }) => useBenchmarkVisibilitySettings(id),
      { initialProps: { id: 1 } },
    )

    act(() => {
      result.current.toggleManualRank(2)
      result.current.setAutoHideCleared(true)
    })
    expect([...result.current.manuallyHidden]).toEqual([2])
    expect(result.current.autoHideCleared).toBe(true)

    rerender({ id: 2 })
    expect([...result.current.manuallyHidden]).toEqual([])
    expect(result.current.autoHideCleared).toBe(false)

    rerender({ id: 1 })
    expect([...result.current.manuallyHidden]).toEqual([2])
    expect(result.current.autoHideCleared).toBe(true)
  })

  it('reads existing benchmark preferences and persists changes to the same key', () => {
    const key = 'page:/benchmarks:bench:visibility:7:count'
    localStorage.setItem(key, '5')
    const { result } = renderHook(() => useBenchmarkVisibilitySettings(7))
    expect(result.current.visibleRankCount).toBe(5)
    act(() => result.current.setVisibleRankCount(3))
    expect(localStorage.getItem(key)).toBe('3')
  })

  it('seeds an uncustomised benchmark from the page-wide preferences', () => {
    const defaults = renderHook(() => useBenchmarkVisibilitySettings())
    act(() => {
      defaults.result.current.toggleManualRank(0)
      defaults.result.current.toggleManualRank(1)
      defaults.result.current.setAutoHideCleared(true)
    })
    const { result } = renderHook(() => useBenchmarkVisibilitySettings(9))
    expect([...result.current.manuallyHidden]).toEqual([0, 1])
    expect(result.current.autoHideCleared).toBe(true)
  })
})
