// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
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

describe('searchable', () => {
  const scenarios = ['Tile Frenzy', 'Air Pure', 'Pasu'].map(name => ({ value: name, label: name }))
  const listed = () => screen.queryAllByRole('option').map(option => option.textContent)
  const open = (change = vi.fn()) => {
    render(<Dropdown searchable label="Scenario" value="Pasu" onChange={change} options={scenarios} />)
    const button = screen.getByRole('button', { name: 'Scenario' })
    fireEvent.click(button)
    return { button, change, input: screen.getByRole<HTMLInputElement>('textbox', { name: 'Search Scenario' }) }
  }
  const press = (key: string) => fireEvent.keyDown(document.activeElement!, { key })

  it('opens on the search field with every option in alphabetical order', () => {
    const { input } = open()
    expect(document.activeElement).toBe(input)
    expect(listed()).toEqual(['Air Pure', 'Pasu', 'Tile Frenzy'])
    expect(screen.getByRole('listbox', { name: 'Scenario' })).toBeTruthy()
    expect(screen.getByRole('option', { selected: true }).textContent).toBe('Pasu')
  })

  it('ranks matches, reports when there are none, and starts empty on the next opening', () => {
    const { button, input } = open()
    fireEvent.change(input, { target: { value: 'p' } })
    expect(listed()).toEqual(['Pasu', 'Air Pure'])
    fireEvent.change(input, { target: { value: 'zzz' } })
    expect(listed()).toEqual([])
    expect(screen.getByText('No options')).toBeTruthy()
    fireEvent.click(button)
    fireEvent.click(button)
    expect(screen.getByRole<HTMLInputElement>('textbox').value).toBe('')
    expect(listed()).toHaveLength(3)
  })

  it.each(['ArrowDown', 'Tab'])('moves from the search field to the options with %s, back up, and selects with Enter', key => {
    const { button, change, input } = open()
    press(key)
    expect(document.activeElement?.textContent).toBe('Air Pure')
    press('ArrowUp')
    expect(document.activeElement).toBe(input)
    press(key)
    press('ArrowDown')
    press('Enter')
    expect(change).toHaveBeenCalledWith('Pasu')
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(document.activeElement).toBe(button)
  })

  it('closes on Escape without selecting, and on a click outside', () => {
    const { button, change } = open()
    press('Escape')
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(document.activeElement).toBe(button)
    fireEvent.click(button)
    fireEvent.mouseDown(document.body)
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(change).not.toHaveBeenCalled()
  })

  it('opens from the keyboard onto the search field', async () => {
    render(<Dropdown searchable ariaLabel="Rank benchmark" value="Pasu" onChange={vi.fn()} options={scenarios} />)
    fireEvent.keyDown(screen.getByRole('button', { name: 'Rank benchmark' }), { key: 'ArrowDown' })
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Search Rank benchmark' }))
  })
})
