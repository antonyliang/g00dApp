// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useScenarioModifiers } from '../../../hooks/useScenarioModifiers'
import { SettingsScenarioModifiers } from './SettingsScenarioModifiers'

const api = vi.hoisted(() => ({ getRatingRuns: vi.fn() }))
vi.mock('../../../lib/internal', () => api)

beforeEach(() => {
  api.getRatingRuns.mockResolvedValue([{ name: 'BeanTS' }, { name: 'BeanTS' }, { name: 'BeanTS Gigantic' }])
})
afterEach(() => {
  cleanup()
  vi.resetAllMocks()
  vi.restoreAllMocks()
  localStorage.clear()
})

it('scans on demand and previews opt-in changes to the number of families before applying', async () => {
  render(<SettingsScenarioModifiers unsavedFolder={false} />)
  expect(api.getRatingRuns).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Build dictionary' }))
  const suggestion = await screen.findByRole<HTMLInputElement>('checkbox', { name: 'gigantic' })
  expect(suggestion.checked).toBe(false)
  expect(screen.getByText('BeanTS · BeanTS Gigantic')).toBeTruthy()
  expect(screen.getByText('2 scenarios · 2 families')).toBeTruthy()
  fireEvent.click(suggestion)
  expect(screen.getByText('2 scenarios · 1 family')).toBeTruthy()
  fireEvent.click(screen.getByText('Preview families with multiple variants (1)'))
  expect(screen.getByRole('listitem').textContent).toContain('BeanTS · BeanTS Gigantic')
  expect(screen.getByText(/recalculates your full Aim Rating history/)).toBeTruthy()
  expect(screen.getByRole('status').textContent).toBe('Built-in dictionary')
  fireEvent.click(screen.getByRole('button', { name: 'Apply dictionary' }))
  expect(renderHook(useScenarioModifiers).result.current.extras).toEqual(['gigantic'])
})

it('preserves existing additions on refresh, even without fresh examples, and allows removal', async () => {
  const { result } = renderHook(useScenarioModifiers)
  act(() => result.current.save(['gigantic', 'tiny']))
  render(<SettingsScenarioModifiers unsavedFolder={false} />)
  fireEvent.click(screen.getByRole('button', { name: 'Refresh dictionary' }))
  expect(await screen.findByText('No new modifiers found.')).toBeTruthy()
  const previous = screen.getByRole<HTMLInputElement>('checkbox', { name: 'tiny' })
  expect(previous.checked).toBe(true)
  fireEvent.click(previous)
  fireEvent.click(screen.getByRole('button', { name: 'Apply dictionary' }))
  expect(result.current.extras).toEqual(['gigantic'])
})

it('blocks scans and applying previews while the stats folder is unsaved, and discards canceled changes', async () => {
  const view = render(<SettingsScenarioModifiers unsavedFolder />)
  fireEvent.click(screen.getByRole('button', { name: 'Build dictionary' }))
  expect(api.getRatingRuns).not.toHaveBeenCalled()
  view.rerender(<SettingsScenarioModifiers unsavedFolder={false} />)
  fireEvent.click(screen.getByRole('button', { name: 'Build dictionary' }))
  fireEvent.click(await screen.findByRole('checkbox'))
  view.rerender(<SettingsScenarioModifiers unsavedFolder />)
  fireEvent.click(screen.getByRole('button', { name: 'Apply dictionary' }))
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(screen.getByRole('status').textContent).toBe('Built-in dictionary')
  expect(screen.queryByRole('checkbox')).toBeNull()
})

it('keeps the dictionary on read errors or empty history and supports retrying a failed save', async () => {
  api.getRatingRuns.mockRejectedValueOnce(new Error('unreadable')).mockResolvedValueOnce([])
  api.getRatingRuns.mockResolvedValue([{ name: 'BeanTS' }])
  vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => { throw new Error('disk full') })
  render(<SettingsScenarioModifiers unsavedFolder={false} />)
  const scan = screen.getByRole('button', { name: 'Build dictionary' })
  fireEvent.click(scan)
  expect(await screen.findByText(/unreadable/)).toBeTruthy()
  fireEvent.click(scan)
  expect(await screen.findByText(/No scenarios found/)).toBeTruthy()
  expect(screen.getByRole('status').textContent).toBe('Built-in dictionary')
  fireEvent.click(scan)
  const apply = await screen.findByRole('button', { name: 'Apply dictionary' })
  fireEvent.click(apply)
  expect(screen.getByRole('alert').textContent).toContain('disk full')
  fireEvent.click(apply)
  expect(screen.getByRole('button', { name: 'Refresh dictionary' })).toBeTruthy()
  expect(screen.getByRole('status').textContent).toContain('Dictionary saved.')
})
