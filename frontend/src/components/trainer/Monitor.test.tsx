// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { addTracked, computeTrackedProgress } from '../../lib/trainer/tracker'
import { Monitor } from './Monitor'
import { WindowSetAlwaysOnTop, WindowSetSize, WindowSetPosition } from '../../../wailsjs/runtime'
import { LaunchScenario } from '../../../wailsjs/go/main/App'

vi.mock('../../../wailsjs/go/main/App', () => ({ LaunchScenario: vi.fn() }))
vi.mock('../../../wailsjs/runtime', () => ({
  WindowSetAlwaysOnTop: vi.fn(), WindowSetSize: vi.fn(), WindowSetPosition: vi.fn(),
  WindowIsMaximised: async () => false, WindowGetSize: async () => ({ w: 1200, h: 900 }),
  WindowGetPosition: async () => ({ x: 234, y: 56 }),
}))

it('shows the latest menu run, launches the chosen scenario and restores the desktop window', async () => {
  const items = ['Air', 'Pasu'].map(name => computeTrackedProgress(addTracked([], name)[0], [], null))
  const latest = new Map([['Pasu', { score: 941, cm360: 30, ts: 10 }]])
  const view = render(<Monitor items={items} latest={latest} onClose={vi.fn()} />)
  await act(async () => {})
  expect(screen.getByRole('heading').textContent).toBe('Pasu')
  expect(screen.getByText('941')).toBeTruthy()
  expect(WindowSetAlwaysOnTop).toHaveBeenCalledWith(true)
  fireEvent.click(screen.getByRole('button', { name: 'Play Air' }))
  expect(LaunchScenario).toHaveBeenCalledWith('Air')
  view.unmount()
  expect(WindowSetAlwaysOnTop).toHaveBeenLastCalledWith(false)
  expect(WindowSetSize).toHaveBeenLastCalledWith(1200, 900)
  expect(WindowSetPosition).toHaveBeenLastCalledWith(234, 56)
})
