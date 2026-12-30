// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { useThresholdTracker } from '../../hooks/useThresholdTracker'
import { useUIState } from '../../hooks/useUIState'
import { computeTrackedProgress, makeGoal } from '../../lib/trainer/tracker'
import { Menus } from './Menus'

afterEach(cleanup)

const runs = [100, 200, 300].map(ts => ({ ts, score: 950, cm360: 30 }))

function Training() {
  const tracker = useThresholdTracker()
  const [selected] = useUIState('trainer:activeScenario', '')
  const air = tracker.tracked.find(item => item.name === 'Air')!
  const progress = computeTrackedProgress(air, runs, { from: tracker.clearedAt ?? 0, through: 300 })
  const goal = progress.goals[0]
  return <>
    <Menus tracker={tracker} ratio={0.95} onNewMenu={() => {}} />
    <button onClick={() => tracker.clearProgress(250)}>Clear progress</button>
    <output aria-label="Selection">{selected}</output>
    <output aria-label="Air plays">{progress.playCount}</output>
    <output aria-label="Air progress">{goal.qualified}/{goal.goal.required} at {goal.threshold}</output>
  </>
}

it('resumes each menu with its own target, completion, reset time and selected scenario', () => {
  const pasu = { name: 'Pasu', goals: [makeGoal('g1', { threshold: 800 })] }
  const air = { name: 'Air', goals: [makeGoal('g1', { threshold: 900, required: 3 })] }
  localStorage.setItem('trainer:menus', JSON.stringify([
    { name: 'Warmup', favorite: false, items: [pasu, air] },
    { name: 'Tracking', favorite: false, items: [pasu, air] },
  ]))
  localStorage.setItem('trainer:activeMenu', JSON.stringify('Warmup'))
  localStorage.setItem('trainer:activeScenario', JSON.stringify('Air'))
  localStorage.setItem('trainer:thresholdTracker:clearedAt', '150')
  // Warmup has an edited target and a completed goal whose run is missing from the live history.
  const completed = makeGoal('g1', {
    threshold: 980, required: 1,
    achieved: { at: 240, plays: [{ ts: 240, score: 990, cm360: 30, isPB: true }] },
  })
  localStorage.setItem('trainer:thresholdTracker', JSON.stringify([pasu, { name: 'Air', goals: [completed] }]))

  render(<Training />)
  expect(screen.queryByRole('combobox', { name: 'Current menu' })).toBeNull()
  const choose = (name: string) => {
    fireEvent.click(screen.getByRole('button', { name: 'My menus' }))
    const row = within(screen.getByText(name, { selector: 'strong' }).closest('section')!)
    fireEvent.click(row.getByRole('button', { name: 'Select' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  }
  const progress = () => screen.getByLabelText('Air progress').textContent
  expect(progress()).toBe('1/1 at 980')

  choose('Tracking')
  expect(screen.getByLabelText('Selection').textContent).toBe('Pasu')
  expect(progress()).toBe('3/3 at 900')
  fireEvent.click(screen.getByRole('button', { name: 'Clear progress' }))
  expect(progress()).toBe('1/3 at 900')

  choose('Warmup')
  expect(screen.getByLabelText('Selection').textContent).toBe('Air')
  expect(progress()).toBe('1/1 at 980')
  expect(screen.getByLabelText('Air plays').textContent).toBe('2')
  choose('Tracking')
  expect(progress()).toBe('1/3 at 900')
})
