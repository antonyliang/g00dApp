// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { useBenchmarkVisibilitySettings, visibilityKeyPrefix } from './useBenchmarkVisibility'

// useUIState keeps one module-level store, so each test gets its own route and
// with it its own page-scoped keys.
let routeSeq = 0
const routed = () => {
  const path = `/visibility-test-${++routeSeq}`
  const wrapper = ({ children }: { children: ReactNode }) => (
    <MemoryRouter initialEntries={[path]}>{children}</MemoryRouter>
  )
  return { path, wrapper }
}

describe('visibilityKeyPrefix', () => {
  it('keys a benchmark by its id, and falls back to the page-wide prefix', () => {
    expect(visibilityKeyPrefix(1234)).toBe('bench:visibility:1234')
    expect(visibilityKeyPrefix(undefined)).toBe('bench:visibility')
  })
})

describe('useBenchmarkVisibilitySettings', () => {
  it('keeps each benchmark\'s rank columns and auto-hide to itself', () => {
    const { wrapper } = routed()
    const { result, rerender } = renderHook(
      ({ id }: { id: number }) => useBenchmarkVisibilitySettings(id),
      { wrapper, initialProps: { id: 1 } },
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

  it('persists per benchmark, under the page route', () => {
    const { path, wrapper } = routed()
    const { result } = renderHook(() => useBenchmarkVisibilitySettings(7), { wrapper })
    act(() => result.current.setVisibleRankCount(3))
    expect(localStorage.getItem(`page:${path}:bench:visibility:7:count`)).toBe('3')
  })

  it('seeds an uncustomised benchmark from the page-wide preferences', () => {
    const { path, wrapper } = routed()
    localStorage.setItem(`page:${path}:bench:visibility:manual`, '[0,1]')
    localStorage.setItem(`page:${path}:bench:visibility:autoHide`, 'true')
    const { result } = renderHook(() => useBenchmarkVisibilitySettings(9), { wrapper })
    expect([...result.current.manuallyHidden]).toEqual([0, 1])
    expect(result.current.autoHideCleared).toBe(true)
  })
})
