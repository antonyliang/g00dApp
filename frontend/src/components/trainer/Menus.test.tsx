// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { useThresholdTracker } from '../../hooks/useThresholdTracker'
import { Menus } from './Menus'
import { ExportPlaylist, LaunchScenario } from '../../../wailsjs/go/main/App'

vi.mock('../../../wailsjs/go/main/App', () => ({ LaunchScenario: vi.fn(), ExportPlaylist: vi.fn(async () => 'Daily.json') }))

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
  expect(screen.queryByRole('combobox', { name: 'Current menu' })).toBeNull()
  click('New menu')
  expect(screen.getByLabelText('Target').textContent).toBe('Pending')
  click('Track')
  click('My menus')
  const dailyRow = () => within(screen.getByText('Daily', { selector: 'strong' }).closest('section')!)
  fireEvent.click(dailyRow().getByRole('button', { name: 'Select' }))
  click('Cancel')
  expect(dailyRow().getByRole('button', { name: 'Select' })).toBeTruthy()
  click('Close dialog')
  expect(screen.getByLabelText('Target').textContent).toBe('Pending')
  click('New menu')
  fireEvent.change(screen.getByLabelText('Save as'), { target: { value: 'Second' } })
  click('Save and continue')
  click('My menus')
  expect(screen.getByText('Second', { selector: 'strong' })).toBeTruthy()
  expect(dailyRow().getByRole<HTMLButtonElement>('button', { name: 'Update' }).disabled).toBe(true)
  fireEvent.click(dailyRow().getByRole('button', { name: 'Select' }))
  expect(screen.getByLabelText('Target').textContent).toBe('850')
  click('My menus')
  const daily = dailyRow()
  expect(daily.getByRole<HTMLButtonElement>('button', { name: 'Current' }).disabled).toBe(true)
  fireEvent.click(daily.getByRole('button', { name: 'Update' }))
  click('Cancel')
  fireEvent.click(daily.getByText('Scenarios and menu actions'))
  fireEvent.click(daily.getByRole('button', { name: 'Export to KovaaK’s' }))
  expect(await screen.findByText('Playlist saved to Daily.json')).toBeTruthy()
  expect(ExportPlaylist).toHaveBeenCalledWith('Daily', ['Pasu'])
  const play = daily.getByRole('button', { name: 'Play Pasu in KovaaK’s' })
  vi.mocked(LaunchScenario).mockRejectedValueOnce(new Error('Steam unavailable'))
  fireEvent.click(play)
  expect(await screen.findByText(/Steam unavailable/)).toBeTruthy()
  expect(LaunchScenario).toHaveBeenCalledWith('Pasu')
  expect(screen.getByLabelText('Target').textContent).toBe('850')
  click('Start fresh')
  fireEvent.click(within(screen.getByRole('dialog', { name: 'Start Daily?' })).getByRole('button', { name: 'Start' }))
  expect(screen.getByLabelText('Target').textContent).toBe('Pending')
  expect(localStorage.getItem('trainer:activeMenu')).toBe('"Daily"')
  expect(localStorage.getItem('trainer:activeScenario')).toBe('"Pasu"')

  click('Change target')
  click('My menus')
  fireEvent.click(dailyRow().getByRole('button', { name: 'Update' }))
  fireEvent.click(within(screen.getByRole('dialog', { name: 'Update Daily?' })).getByRole('button', { name: 'Update' }))
  fireEvent.click(dailyRow().getByText('Scenarios and menu actions'))
  click('Start fresh')
  fireEvent.click(within(screen.getByRole('dialog', { name: 'Start Daily?' })).getByRole('button', { name: 'Start' }))
  expect(screen.getByLabelText('Target').textContent).toBe('850')
})
