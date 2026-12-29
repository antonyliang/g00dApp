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
    <Menus tracker={tracker} ratio={0.95} />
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
  fireEvent.change(screen.getByLabelText('Start saved menu'), { target: { value: 'Daily' } })
  click('Cancel')
  expect(screen.getByLabelText('Target').textContent).toBe('850')
  expect(screen.getByLabelText('Target').textContent).toBe('850')
  click('My menus')
  fireEvent.click(screen.getByText('Scenarios and menu actions'))
  click('Export to KovaaK’s')
  expect(await screen.findByText('Playlist saved to Daily.json')).toBeTruthy()
  expect(ExportPlaylist).toHaveBeenCalledWith('Daily', ['Pasu'])
  click('Start')
  fireEvent.click(within(screen.getByRole('dialog', { name: 'Start Daily?' })).getByRole('button', { name: 'Start' }))
  expect(screen.getByLabelText('Target').textContent).toBe('Pending')
  expect(localStorage.getItem('trainer:activeMenu')).toBe('"Daily"')
  expect(localStorage.getItem('trainer:activeScenario')).toBe('"Pasu"')
})
