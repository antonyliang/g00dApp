// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useBenchmarkVisibility } from './useBenchmarkVisibility'

describe('useBenchmarkVisibility', () => {
  it('keeps each benchmark\'s rank columns and auto-hide to itself', () => {
    const { result, rerender } = renderHook(
      ({ id }: { id: number }) => useBenchmarkVisibility(null, id),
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
    const { result } = renderHook(() => useBenchmarkVisibility(null, 7))
    expect(result.current.visibleRankCount).toBe(5)
    act(() => result.current.setVisibleRankCount(3))
    expect(localStorage.getItem(key)).toBe('3')
  })
})
