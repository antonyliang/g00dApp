// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Dropdown } from './Dropdown'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const options = [{ value: 'a', label: 'Alpha' }, { value: 'b', label: 'Beta' }]

it('opens up and toward the center near the lower-right edge, then follows the trigger on scroll', () => {
  render(<Dropdown label="Scenario" value="a" onChange={vi.fn()} options={options} />)
  const button = screen.getByRole('button', { name: 'Scenario' })
  const bounds = vi.spyOn(button.parentElement!, 'getBoundingClientRect')
  bounds.mockReturnValue(new DOMRect(window.innerWidth - 140, window.innerHeight - 120, 120, 30))
  fireEvent.click(button)
  const popup = screen.getByRole('listbox').parentElement!
  expect(popup.style.bottom).toBe('124px')
  expect(popup.style.right).toBe('20px')
  fireEvent.mouseDown(popup) // Dragging the popup scrollbar should keep it open.
  expect(screen.getByRole('listbox')).toBeTruthy()
  bounds.mockReturnValue(new DOMRect(20, 10, 120, 30))
  fireEvent.scroll(window)
  expect(popup.style.bottom).toBe('')
  expect(popup.style.top).toBe('44px')
  expect(popup.style.left).toBe('20px')
})

it('returns focus to the control on dismissal and selection', () => {
  const change = vi.fn()
  render(<Dropdown label="Difficulty" value="a" onChange={change} options={options} />)
  const button = screen.getByRole('button')
  fireEvent.click(button)
  fireEvent.keyDown(screen.getByRole('option', { name: 'Beta' }), { key: 'Escape' })
  expect(change).not.toHaveBeenCalled()
  expect(document.activeElement).toBe(button)
  fireEvent.click(button)
  fireEvent.click(screen.getByRole('option', { name: 'Beta' }))
  expect(change).toHaveBeenCalledWith('b')
  expect(document.activeElement).toBe(button)
})
