// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { useThresholdTracker } from '../../hooks/useThresholdTracker'
import { Menus } from './Menus'
import { ExportPlaylist } from '../../../wailsjs/go/main/App'

vi.mock('../../../wailsjs/go/main/App', () => ({ ExportPlaylist: vi.fn(async () => 'Daily.json') }))

afterEach(cleanup)
function Trainer() {
  const tracker = useThresholdTracker()
  return <>
    <button onClick={() => tracker.track('Pasu', 0.95)}>Track</button>
    <button onClick={() => tracker.updateGoalFor('Pasu', 'g1', { threshold: 850 })}>Change target</button>
    <output aria-label="Target">{tracker.tracked[0]?.goals[0]?.threshold ?? 'Pending'}</output>
    <Menus tracker={tracker} ratio={0.95} onNewMenu={() => {}} />
  </>
}

it('keeps saved menus separate from active edits, exports only names and confirms replacement', async () => {
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
  render(<Trainer />)
  click('Track')
  click('My menus')
  fireEvent.change(screen.getByLabelText('Menu name'), { target: { value: 'Daily' } })
  click('Save current menu')
  expect(localStorage.getItem('trainer:menus')).toContain('Daily')
  click('Close dialog')
  click('Change target')
  const picker = screen.getByLabelText<HTMLSelectElement>('Current menu')
  expect(picker.value).toBe('Daily')
  expect(screen.queryByText('Switch menu')).toBeNull()
  click('New menu')
  expect(screen.getByLabelText('Target').textContent).toBe('Pending')
  expect(picker.selectedOptions[0].textContent).toBe('Untitled menu')
  click('Track')
  fireEvent.change(picker, { target: { value: 'Daily' } })
  click('Cancel')
  expect(picker.value).toBe('')
  click('New menu')
  fireEvent.change(screen.getByLabelText('Save as'), { target: { value: 'Second' } })
  click('Save and continue')
  expect(screen.getByRole('option', { name: 'Second' })).toBeTruthy()
  fireEvent.change(picker, { target: { value: 'Daily' } })
  expect(screen.getByLabelText('Target').textContent).toBe('850')
  click('My menus')
  const daily = within(screen.getByText('Daily', { selector: 'strong' }).closest('section')!)
  fireEvent.click(daily.getByText('Scenarios and menu actions'))
  fireEvent.click(daily.getByRole('button', { name: 'Export to KovaaK’s' }))
  expect(await screen.findByText('Playlist saved to Daily.json')).toBeTruthy()
  expect(ExportPlaylist).toHaveBeenCalledWith('Daily', ['Pasu'])
  click('Start fresh')
  fireEvent.click(within(screen.getByRole('dialog', { name: 'Start Daily?' })).getByRole('button', { name: 'Start' }))
  expect(screen.getByLabelText('Target').textContent).toBe('Pending')
  expect(localStorage.getItem('trainer:activeMenu')).toBe('"Daily"')
  expect(localStorage.getItem('trainer:activeScenario')).toBe('"Pasu"')
})
