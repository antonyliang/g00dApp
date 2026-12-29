// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ListDetail } from './ListDetail'

vi.mock('./VirtualizedList', () => ({ VirtualizedList: () => <div>List rows</div> }))
beforeEach(() => { vi.useFakeTimers(); vi.stubGlobal('PointerEvent', MouseEvent) })
afterEach(() => {
  cleanup(); vi.clearAllTimers(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); localStorage.clear()
  document.body.style.cursor = ''; document.body.style.userSelect = ''
})
const list = (id: string) => <ListDetail id={id} items={[]} renderItem={item => item} detail="Details" />

describe('ListDetail resize lifecycle', () => {
  it('retains persisted width on a handle click without movement', () => {
    const id = 'persisted-no-movement'; localStorage.setItem(`ListDetail:${id}:width`, '400')
    const view = render(list(id)), sidebar = view.container.querySelector('[aria-expanded]') as HTMLElement
    expect(sidebar.style.width).toBe('400px')
    fireEvent.pointerDown(screen.getByRole('separator'), { clientX: 400 }); fireEvent.pointerUp(window)
    expect(sidebar.style.width).toBe('400px')
    expect(localStorage.getItem(`ListDetail:${id}:width`)).toBe('400')
  })
  it('restores global styles and detaches listeners when unmounted during a drag', () => {
    document.body.style.cursor = 'crosshair'; document.body.style.userSelect = 'text'
    const view = render(list('unmount-drag'))
    fireEvent.pointerDown(screen.getByRole('separator'), { clientX: 280 }); fireEvent.pointerMove(window, { clientX: 350 })
    expect(document.body.style.cursor).toBe('col-resize'); expect(document.body.style.userSelect).toBe('none')
    view.unmount()
    expect(document.body.style.cursor).toBe('crosshair'); expect(document.body.style.userSelect).toBe('text')
    fireEvent.pointerUp(window)
    expect(localStorage.getItem('ListDetail:unmount-drag:width')).toBeNull()
  })
  it.each(['pointercancel', 'blur'])('commits final width and restores styles on %s', event => {
    document.body.style.cursor = 'crosshair'
    const id = `end-${event}`, view = render(list(id))
    fireEvent.pointerDown(screen.getByRole('separator'), { clientX: 280 }); fireEvent.pointerMove(window, { clientX: 350 })
    fireEvent(window, new Event(event))
    expect((view.container.querySelector('[aria-expanded]') as HTMLElement).style.width).toBe('350px')
    expect(localStorage.getItem(`ListDetail:${id}:width`)).toBe('350')
    expect(document.body.style.cursor).toBe('crosshair')
  })
  it('cancels a pending hover timeout on unmount', () => {
    const timers = vi.spyOn(window, 'setTimeout'), clear = vi.spyOn(window, 'clearTimeout')
    const id = 'hover-unmount'; localStorage.setItem(`ListDetail:${id}:collapsed`, 'true')
    const view = render(list(id)), sidebarContainer = view.container.firstElementChild!.firstElementChild!
    fireEvent.pointerLeave(sidebarContainer)
    const hoverTimer = timers.mock.calls.findIndex(([, delay]) => delay === 80)
    expect(hoverTimer).toBeGreaterThanOrEqual(0)
    const handle = timers.mock.results[hoverTimer].value
    view.unmount(); expect(clear).toHaveBeenCalledWith(handle)
    act(() => { vi.runOnlyPendingTimers() })
  })
})
