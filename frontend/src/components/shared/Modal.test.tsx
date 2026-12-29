// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Modal } from './Modal'

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { cleanup(); vi.clearAllTimers(); vi.useRealTimers(); document.body.style.overflow = '' })
const focusTimers = () => act(() => { vi.runOnlyPendingTimers() })

describe('Modal global ownership', () => {
  it('keeps scrolling locked when a closed sibling unmounts and restores the prior style', () => {
    document.body.style.overflow = 'scroll'
    const onClose = vi.fn()
    const view = render(<><Modal isOpen onClose={onClose} title="Open">Content</Modal><Modal isOpen={false} onClose={onClose}>Closed</Modal></>)
    expect(document.body.style.overflow).toBe('hidden')
    view.rerender(<Modal isOpen onClose={onClose} title="Open">Content</Modal>)
    expect(document.body.style.overflow).toBe('hidden')
    view.unmount()
    expect(document.body.style.overflow).toBe('scroll')
  })
  it('only closes the top dialog on Escape and restores focus through the stack', () => {
    const firstClose = vi.fn(), secondClose = vi.fn()
    const dialogs = (second: boolean) => <>
      <Modal isOpen onClose={firstClose} title="First"><input aria-label="First input" /></Modal>
      <Modal isOpen={second} onClose={secondClose} title="Second">Second content</Modal>
    </>
    const view = render(dialogs(false)); focusTimers()
    const firstFocus = document.activeElement
    view.rerender(dialogs(true)); focusTimers()
    expect(screen.getByRole('dialog', { name: 'Second' }).contains(document.activeElement)).toBe(true)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(secondClose).toHaveBeenCalledTimes(1)
    expect(firstClose).not.toHaveBeenCalled()
    view.rerender(dialogs(false))
    expect(document.body.style.overflow).toBe('hidden')
    expect(document.activeElement).toBe(firstFocus)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(firstClose).toHaveBeenCalledTimes(1)
  })
  it('keeps focus inside the lower dialog when both opened in the same commit', () => {
    const opener = document.createElement('button'); document.body.append(opener); opener.focus()
    const dialogs = (second: boolean) => <>
      <Modal isOpen onClose={vi.fn()} title="First">First content</Modal>
      <Modal isOpen={second} onClose={vi.fn()} title="Second">Second content</Modal>
    </>
    const view = render(dialogs(true)); focusTimers()
    view.rerender(dialogs(false))
    expect(screen.getByRole('dialog', { name: 'First' }).contains(document.activeElement)).toBe(true)
    view.unmount()
    expect(document.activeElement).toBe(opener)
    opener.remove()
  })
  it('preserves edited input focus after parent rerender and uses the latest close callback', () => {
    const oldClose = vi.fn(), newClose = vi.fn()
    const view = render(<Modal isOpen onClose={oldClose} title="Edit"><input aria-label="Notes" /></Modal>)
    focusTimers()
    const input = screen.getByRole('textbox', { name: 'Notes' }); input.focus()
    fireEvent.change(input, { target: { value: 'draft' } })
    view.rerender(<Modal isOpen onClose={newClose} title="Edit"><input aria-label="Notes" /></Modal>); focusTimers()
    expect(document.activeElement).toBe(input)
    expect((input as HTMLInputElement).value).toBe('draft')
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(newClose).toHaveBeenCalledTimes(1)
    expect(oldClose).not.toHaveBeenCalled()
  })
  it('cancels deferred focus and restores opener focus on unmount', () => {
    const opener = document.createElement('button'); document.body.append(opener); opener.focus()
    const view = render(<Modal isOpen onClose={vi.fn()}>Content</Modal>)
    view.unmount(); focusTimers()
    expect(document.activeElement).toBe(opener)
    expect(vi.getTimerCount()).toBe(0)
    opener.remove()
  })
})
