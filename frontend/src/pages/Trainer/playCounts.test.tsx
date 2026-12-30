// @vitest-environment jsdom
// Its own file because useUIState caches the tracker list at module level, so a
// second render in index.test.tsx would inherit that test's tracked scenarios.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useThresholdTracker } from '../../hooks/useThresholdTracker'
import { StoreProvider, useStore } from '../../hooks/useStore'
import { NOW, run } from '../../lib/analysis/testFixtures'
import { makeGoal } from '../../lib/trainer/tracker'
import { TrainerPage } from './index'

const api = vi.hoisted(() => ({
  getScenarioHistory: vi.fn(),
  getSettings: vi.fn(),
  getBenchmarks: vi.fn(),
  getFavoriteBenchmarks: vi.fn(),
  getAllBenchmarkProgresses: vi.fn(),
  getScenarioPlayCounts: vi.fn(),
}))
vi.mock('../../lib/internal', () => api)
vi.mock('../../../wailsjs/runtime', () => ({ EventsOn: () => () => {} }))

const minute = 60_000
const runs = [
  run(102, NOW, 'Alpha'),
  run(101, NOW - minute, 'Alpha'),
]

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  localStorage.setItem('page:/trainer:period', JSON.stringify('today'))
  localStorage.setItem('trainer:thresholdTracker', JSON.stringify([
    { name: 'Alpha', goals: [makeGoal('g1', { threshold: 100 })] },
    { name: 'Beta', goals: [makeGoal('g2', { threshold: 200 })] },
  ]))
  api.getScenarioHistory.mockImplementation(async (name: string) => runs.filter(r => r.stats.Scenario === name))
  api.getSettings.mockResolvedValue({ scenarioNotes: {} })
  api.getFavoriteBenchmarks.mockResolvedValue(['VT-S5'])
  // The catalog and VT scenarios are in reverse display order.
  api.getBenchmarks.mockResolvedValue([{
    benchmarkName: 'Aim', abbreviation: 'AB', color: '#eef', rankCalculation: '', spreadsheetURL: '',
    difficulties: [{ difficultyName: 'Expert', kovaaksBenchmarkId: 2, sharecode: '' }],
  }, {
    benchmarkName: 'S5', abbreviation: 'VT', color: '#0af', rankCalculation: '', spreadsheetURL: '',
    difficulties: [{ difficultyName: 'Novice', kovaaksBenchmarkId: 1, sharecode: '' }],
  }])
  api.getAllBenchmarkProgresses.mockResolvedValue({
    progresses: {
      1: {
        overallRank: 0,
        benchmarkProgress: 0,
        ranks: [{ name: 'Iron', color: '#888' }, { name: 'Gold', color: '#fc0' }],
        categories: [{ name: 'Clicking', groups: [{ name: 'g', scenarios: [
          { name: 'Beta', score: 100, scenarioRank: 1, thresholds: [0, 50, 150] },
          { name: 'Alpha', score: 102, scenarioRank: 1, thresholds: [0, 50, 150] },
          { name: 'Outside menu', score: 0, scenarioRank: 0, thresholds: [0, 50, 150] },
        ] }] }],
      },
      2: {
        overallRank: 0,
        benchmarkProgress: 0,
        ranks: [{ name: 'Jade', color: '#0af' }],
        categories: [{ name: 'Tracking', groups: [{ name: 'g', scenarios: [
          { name: 'Beta', score: 100, scenarioRank: 0, thresholds: [0, 300] },
        ] }] }],
      },
    },
    failures: {},
  })
  // Raw on-disk names, which can differ from benchmark names in casing.
  api.getScenarioPlayCounts.mockResolvedValue({ alpha: 57 })
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  localStorage.clear()
  vi.useRealTimers()
})

describe('Trainer play counts', () => {
  it('only shows favorite benchmarks even when a scenario belongs to several', async () => {
    render(
      <MemoryRouter initialEntries={['/trainer']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <StoreProvider><TrainerPage /></StoreProvider>
      </MemoryRouter>,
    )
    await act(async () => {})
    const ranks = within(screen.getByRole('region', { name: 'Training menu ranks' }))
    expect(ranks.getByRole('button', { name: 'Rank column settings for S5 · Novice' })).toBeTruthy()
    expect(ranks.queryByRole('button', { name: /Aim · Expert/ })).toBeNull()
    expect(ranks.getAllByRole('button', { name: 'Beta' })).toHaveLength(1)
  })

  it('groups menu ranks before play and keeps session and all-time counts separate', async () => {
    api.getFavoriteBenchmarks.mockResolvedValue(['VT-S5', 'AB-Aim'])
    vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockImplementation(function (this: Element) {
      return this.textContent === 'Alpha' ? 354 : 150
    })
    function useStoreState() { return useStore(state => state) }
    let store!: ReturnType<typeof useStoreState>
    function ConnectStore() { store = useStoreState(); return null }

    render(
      <MemoryRouter initialEntries={['/trainer']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <StoreProvider><ConnectStore /><TrainerPage /></StoreProvider>
      </MemoryRouter>,
    )
    await act(async () => store.setScenarios([]))
    const chart = within(screen.getByRole('figure'))
    expect(chart.getByText('Iron 50')).toBeTruthy()
    expect(chart.queryByText(/S5/)).toBeNull()

    const ranks = within(screen.getByRole('region', { name: 'Training menu ranks' }))
    expect(ranks.getAllByRole('button', { name: /Rank column settings/ }).map(b => b.getAttribute('aria-label'))).toEqual([
      'Rank column settings for S5 · Novice',
      'Rank column settings for Aim · Expert',
    ])
    expect(ranks.getAllByRole('button', { name: /^(Alpha|Beta)$/ }).map(b => b.textContent)).toEqual(['Alpha', 'Beta', 'Beta'])
    expect(ranks.queryByText('Outside menu')).toBeNull()
    expect(ranks.queryByText('Target')).toBeNull()
    expect(ranks.getByText('57')).toBeTruthy()
    expect(ranks.getAllByText('N/A')).toHaveLength(2)
    for (const button of ranks.getAllByRole('button', { name: /^(Alpha|Beta)$/ })) {
      const grid = button.closest<HTMLElement>('[style*="grid-template-columns"]')!
      expect(parseFloat(grid.style.gridTemplateColumns)).toBeGreaterThanOrEqual(354)
    }
    expect(ranks.getByRole('button', { name: 'Alpha' }).closest('[aria-current="true"]')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Select Beta' }))
    expect(ranks.getByRole('button', { name: 'Alpha' }).closest('[aria-current="true"]')).toBeNull()
    for (const beta of ranks.getAllByRole('button', { name: 'Beta' })) {
      expect(beta.closest('[aria-current="true"]')).toBeTruthy()
    }
    fireEvent.click(screen.getByRole('button', { name: 'Select Alpha' }))
    await act(async () => store.setScenarios(runs))

    expect(screen.getByTitle('2 plays counted in this session, at any sensitivity')).toBeTruthy()
    expect(ranks.getByText('57')).toBeTruthy()
    expect(ranks.queryByText('2')).toBeNull()
    expect(screen.queryByLabelText('Count plays for')).toBeNull()
    expect(screen.getByRole('heading', { level: 2, name: 'Training Menu' })).toBeTruthy()
    await act(async () => store.setScenarios([...runs, run(99, NOW - 60 * minute, 'Alpha')]))
    expect(screen.getByTitle('2 plays counted in this session, at any sensitivity')).toBeTruthy()
    expect(ranks.getByText('57')).toBeTruthy()
    expect(within(screen.getByRole('button', { name: 'Select Alpha' })).getByText('2 plays')).toBeTruthy()
    expect(ranks.getAllByText('N/A')).toHaveLength(2)
    expect(ranks.getByText('Iron')).toBeTruthy()
    fireEvent.click(ranks.getByRole('button', { name: 'Rank column settings for S5 · Novice' }))
    const dialog = within(screen.getByRole('dialog'))
    fireEvent.click(dialog.getByRole('tab', { name: 'On' }))
    fireEvent.click(dialog.getByLabelText('Target number of visible rank columns'))
    fireEvent.click(screen.getByRole('option', { name: '1' }))
    expect(ranks.queryByText('Iron')).toBeNull()
    expect(ranks.getByText('Gold')).toBeTruthy()
    expect(ranks.getByText('Jade')).toBeTruthy()
    expect(dialog.getByRole('button', { name: 'Iron' }).hasAttribute('disabled')).toBe(true)
    expect(localStorage.getItem('page:/benchmarks:bench:visibility:1:autoHide')).toBe('true')
    expect(localStorage.getItem('page:/benchmarks:bench:visibility:1:count')).toBe('1')
    fireEvent.click(dialog.getByRole('tab', { name: 'Off' }))
    fireEvent.click(dialog.getByRole('button', { name: 'Iron' }))
    expect(ranks.queryByText('Iron')).toBeNull()
    fireEvent.click(dialog.getByRole('button', { name: 'Reset All' }))
    expect(ranks.getByText('Iron')).toBeTruthy()
    fireEvent.click(dialog.getByLabelText('Close dialog'))
  })
})

it('scrolls the Played ranks independently with no scenarios in Training Progress', async () => {
  function Setup() {
    const { clearAll } = useThresholdTracker()
    const { setScenarios } = useStore(s => s)
    return <button onClick={() => { clearAll(); setScenarios([...runs, run(88, NOW - 60 * minute, 'Beta')]) }}>Load untracked runs</button>
  }
  render(
    <MemoryRouter initialEntries={['/trainer']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <StoreProvider><Setup /><TrainerPage /></StoreProvider>
    </MemoryRouter>,
  )
  await act(async () => { fireEvent.click(screen.getByText('Load untracked runs')) })
  const played = screen.getByRole('region', { name: 'Played scenarios' })
  expect(within(played).getByRole('button', { name: /Rank column settings/ })).toBeTruthy()
  expect(within(played).getByText('Played this session')).toBeTruthy()
  expect(within(played).queryByText('Beta')).toBeNull()
  expect(within(played).getByText('Target')).toBeTruthy()
  expect(within(played).getByText('57')).toBeTruthy()
  const scrollBy = vi.fn()
  Object.defineProperties(played, {
    clientWidth: { value: 600 }, scrollWidth: { value: 1000 }, scrollBy: { value: scrollBy },
  })
  fireEvent.scroll(played)
  expect(screen.queryByTitle('Stop tracking Alpha')).toBeNull()
  fireEvent.click(within(played).getByRole('button', { name: 'Show higher ranks' }))
  expect(scrollBy).toHaveBeenCalledWith(expect.objectContaining({ left: expect.any(Number) }))
  expect(scrollBy.mock.calls[0][0].left).toBeGreaterThan(0)
  played.scrollLeft = 400
  fireEvent.scroll(played)
  expect(within(played).getByRole('button', { name: 'Show higher ranks' }).hasAttribute('disabled')).toBe(true)
  fireEvent.click(within(played).getByRole('button', { name: 'Show lower ranks' }))
  expect(scrollBy.mock.calls[1][0].left).toBeLessThan(0)
})
