// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LaunchScenario } from '../../../wailsjs/go/main/App'
import { StoreProvider } from '../../hooks/useStore'
import type { Benchmark, BenchmarkProgress } from '../../types/ipc'
import { BenchmarksDetail } from './BenchmarksDetail'

const api = vi.hoisted(() => ({ getBenchmarks: vi.fn(), getBenchmarkProgress: vi.fn(), getSettings: vi.fn(), getScenarioPlayCounts: vi.fn() }))
vi.mock('../../lib/internal', () => api)
vi.mock('../../../wailsjs/go/main/App', () => ({ LaunchScenario: vi.fn() }))
vi.mock('../../../wailsjs/runtime', () => ({ EventsOn: () => () => {} }))
vi.mock('react-chartjs-2', () => ({ Line: () => null, Bar: () => null, Radar: () => null, Doughnut: () => null }))

const bench: Benchmark = {
  benchmarkName: 'Aim', abbreviation: 'VT', color: '', rankCalculation: '', spreadsheetURL: '',
  difficulties: [
    { difficultyName: 'Novice', kovaaksBenchmarkId: 1, sharecode: 'abc' },
    { difficultyName: 'Advanced', kovaaksBenchmarkId: 2, sharecode: 'def' },
  ],
}
const progress = (name: string): BenchmarkProgress => ({
  overallRank: 0, benchmarkProgress: 12, ranks: [{ name: 'Silver', color: '#ccc' }, { name: 'Gold', color: '#fc0' }],
  categories: [{ name: 'Tracking', groups: [{ scenarios: [{ name, score: 150, scenarioRank: 1, thresholds: [0, 100, 200] }] }] }],
})

const onToggleFav = vi.fn()
const onBack = vi.fn()
const Location = () => { const { pathname, search } = useLocation(); return <output aria-label="Location">{pathname + search}</output> }

// Tab and difficulty are remembered per benchmark id, so each test uses its own.
async function renderDetail(id: string, props: Partial<Parameters<typeof BenchmarksDetail>[0]> = {}) {
  await act(async () => {
    render(
      <MemoryRouter initialEntries={['/benchmarks']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <StoreProvider><Location /><BenchmarksDetail id={id} bench={bench} favorites={[]} onToggleFav={onToggleFav} onBack={onBack} {...props} /></StoreProvider>
      </MemoryRouter>,
    )
  })
}

beforeEach(() => {
  vi.resetAllMocks()
  api.getBenchmarks.mockResolvedValue([])
  api.getBenchmarkProgress.mockImplementation(async (id: number) => progress(id === 1 ? 'ADAD Trance' : 'Hard Trance'))
  api.getSettings.mockResolvedValue({ scenarioNotes: {} })
  api.getScenarioPlayCounts.mockResolvedValue({ '✦ ADAD Trance': 7 })
})
afterEach(cleanup)

describe('BenchmarksDetail', () => {
  it('shows numeric targets with the scoring formula chosen for each scenario', async () => {
    const scores = progress('Gauntlet')
    const rows = scores.categories[0].groups[0].scenarios
    rows[0].score = 940
    rows.push({ ...rows[0], name: 'Timed' })
    api.getBenchmarkProgress.mockResolvedValue(scores)
    api.getSettings.mockResolvedValue({ scenarioNotes: { Gauntlet: { formula: 'decay' } } })
    await renderDetail('targets')
    expect(screen.getByTitle(/Gauntlet .*95%/).textContent).toBe('937')
    expect(screen.getByTitle(/Raw .*95%/).textContent).toBe('893')
  })

  it('shows the rank and energy by the benchmark’s own rules', async () => {
    const scores = { ...progress('ADAD Trance'), categories: [{ name: 'Tracking', groups: [
      { name: 'Smooth', scenarios: [{ name: 'A', score: 150, scenarioRank: 1, thresholds: [0, 100, 200] }, { name: 'B', score: 0, scenarioRank: 0, thresholds: [0, 100, 200] }] },
    ] }, { name: 'Clicking', groups: [
      { name: 'Static', scenarios: [{ name: 'C', score: 200, scenarioRank: 2, thresholds: [0, 100, 200] }] },
    ] }] }
    api.getBenchmarkProgress.mockResolvedValue(scores)
    await renderDetail('energy', { bench: { ...bench, rankCalculation: 'generic-energy' } })
    // 150 and 200 have a harmonic mean of 171.4.
    expect(screen.getByText(/Overall Rank:/).textContent).toBe('Overall Rank: Silver · Energy: 171 · 29 to Gold · Benchmark Progress: 12')
    expect(screen.getByText('Energy').tagName).toBe('DIV')

    cleanup()
    await renderDetail('no-energy', { bench: { ...bench, rankCalculation: 'basic' } })
    expect(screen.getByText(/Overall Rank:/).textContent).toBe('Overall Rank: Silver · Benchmark Progress: 12')
    expect(screen.queryByText('Energy')).toBeNull()
  })

  it('shows the benchmark, its scenarios with play counts, and switches difficulty', async () => {
    await renderDetail('difficulty')
    expect(screen.getByRole('heading', { name: 'Aim' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'ADAD Trance' })).toBeTruthy()
    expect(screen.getByText('7')).toBeTruthy()
    await act(async () => { fireEvent.click(screen.getByText('Advanced')) })
    expect(screen.getByRole('button', { name: 'Hard Trance' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'ADAD Trance' })).toBeNull()
  })

  it('offers trainer, notes and history from the row menu', async () => {
    await renderDetail('menu')
    const name = screen.getByRole('button', { name: 'ADAD Trance' })
    fireEvent.contextMenu(name)
    expect(['Add to trainer', 'Notes & Sensitivity', 'View History'].map(label => screen.getByText(label))).toHaveLength(3)
    expect(screen.queryByText(/play in kovaak/i)).toBeNull()
  })

  it('opens the selected scenario in Review’s Scenarios tab without launching it', async () => {
    await renderDetail('review')
    fireEvent.click(screen.getByRole('button', { name: 'ADAD Trance' }))
    expect(screen.getByLabelText('Location').textContent).toBe('/scenarios?scenario=ADAD%20Trance')
    expect(LaunchScenario).not.toHaveBeenCalled()
  })

  it('launches the scenario without leaving Benchmarks and lets the player retry after an error', async () => {
    vi.mocked(LaunchScenario).mockRejectedValueOnce(new Error('Steam unavailable')).mockResolvedValueOnce(undefined)
    await renderDetail('play')
    const play = screen.getByRole('button', { name: 'Play ADAD Trance in KovaaK’s' })
    await act(async () => { fireEvent.click(play) })
    expect(LaunchScenario).toHaveBeenCalledWith('ADAD Trance')
    expect(screen.getByRole('alert').textContent).toContain('Steam unavailable')
    expect(screen.getByLabelText('Location').textContent).toBe('/benchmarks')

    await act(async () => { fireEvent.click(play) })
    expect(LaunchScenario).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByLabelText('Location').textContent).toBe('/benchmarks')
  })

  it('keeps one header cell per row cell', async () => {
    await renderDetail('grid')
    const row = screen.getByRole('button', { name: 'ADAD Trance' }).closest('.grid')!
    const header = screen.getByText('Plays').closest('.grid')!
    expect(row.children).toHaveLength(header.children.length)
  })

  it('reports favorite and back clicks', async () => {
    await renderDetail('actions', { favorites: ['actions'] })
    fireEvent.click(screen.getByRole('button', { name: 'Unfavorite' }))
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(onToggleFav).toHaveBeenCalledWith('actions')
    expect(onBack).toHaveBeenCalledTimes(1)
  })

  it('shows why progress failed to load and disables sharing', async () => {
    api.getBenchmarkProgress.mockRejectedValue(new Error('offline'))
    await renderDetail('failed')
    expect(screen.getByText('offline')).toBeTruthy()
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Copy share image' }).disabled).toBe(true)
  })
})
