// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useUIState } from '../../hooks/useUIState'
import type { TrainingStats } from '../../types/ipc'
import { StatsPage } from './index'

const api = vi.hoisted(() => ({ getTrainingStats: vi.fn(), getBenchmarks: vi.fn(), getFavoriteBenchmarks: vi.fn(), getBenchmarkProgress: vi.fn() }))
const events = vi.hoisted(() => new Map<string, () => void>())
vi.mock('../../lib/internal', () => api)
vi.mock('../../../wailsjs/runtime', () => ({
  EventsOn: (name: string, handler: () => void) => {
    events.set(name, handler)
    return () => { events.delete(name) }
  },
}))
vi.mock('react-chartjs-2', () => ({ Bar: () => null, Line: (props: { 'aria-label': string }) => <span>{props['aria-label']}</span> }))

const stats: TrainingStats = {
  records: [],
  scenarios: [
    { name: 'Long One', runs: 3, seconds: 5400, avgScore: 10, bestScore: 20 },
    { name: 'Short One', runs: 7, seconds: 420, avgScore: 30, bestScore: 40 },
  ],
  days: [{ date: '2026-10-23', runs: 4, seconds: 1800 }, { date: '2026-10-24', runs: 6, seconds: 4020 }],
  skippedFiles: 0,
}

async function renderPage() {
  await act(async () => {
    render(
      <MemoryRouter initialEntries={['/stats']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <StatsPage />
      </MemoryRouter>,
    )
  })
}
const rowNames = () => screen.getAllByTitle(/^Open .* in Sessions$/).map(el => el.textContent)

const tileValue = (label: string) => screen.getByText(label).nextElementSibling?.textContent

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 9, 24, 12))
  api.getBenchmarks.mockResolvedValue([])
  api.getFavoriteBenchmarks.mockResolvedValue([])
  api.getTrainingStats.mockReset().mockResolvedValue(stats)
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('StatsPage', () => {
  it('shows lifetime totals and sorts scenarios by time, then by a clicked column', async () => {
    await renderPage()
    expect(tileValue('Total time')).toBe('1h 37m')
    expect(tileValue('Average per day')).toBe('48m 30s')
    expect(tileValue('Unique scenarios')).toBe('2')
    expect(rowNames()).toEqual(['Long One', 'Short One'])
    fireEvent.click(screen.getByRole('button', { name: 'Runs' }))
    expect(rowNames()).toEqual(['Short One', 'Long One'])
  })

  it('shows time played today and resets it at local midnight', async () => {
    vi.setSystemTime(new Date(2026, 9, 24, 23, 59, 30))
    await renderPage()
    expect(screen.queryByText('Total runs')).toBeNull()
    expect(tileValue('Time today')).toBe('1h 7m')
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000) })
    expect(tileValue('Time today')).toBe('0s')
  })

  it('selects only favorites and shows lifetime splits even with a restricted timeline', async () => {
    api.getBenchmarks.mockResolvedValue(['Aim', 'Track', 'Other'].map((benchmarkName, i) => ({
      benchmarkName, abbreviation: 'VT', rankCalculation: 'basic', difficulties: [{ difficultyName: 'Easy', kovaaksBenchmarkId: i + 1 }],
    })))
    api.getFavoriteBenchmarks.mockResolvedValue(['VT-Aim', 'VT-Track'])
    api.getBenchmarkProgress.mockResolvedValue({
      ranks: [{ name: 'Silver' }, { name: 'Gold' }],
      categories: [{ groups: [{ scenarios: [
        { name: 'Long One', thresholds: [0, 10, 20] },
        { name: 'Short One', thresholds: [0, 10, 20] },
      ] }] }],
    })
    api.getTrainingStats.mockResolvedValue({ ...stats, records: [
      { scenario: 'Long One', date: '2026-10-23', score: 10, seconds: 1800 },
      { scenario: 'Long One', date: '2026-10-24', score: 20, seconds: 5400 },
      { scenario: 'Short One', date: '2026-10-24', score: 20, seconds: 5700 },
    ] })
    await renderPage()
    const tabs = screen.getAllByRole('tab')
    expect(tabs.map(t => t.textContent)).toEqual(['Summary', 'Timeline'])
    expect(tabs[0].getAttribute('aria-selected')).toBe('true')
    expect(screen.getByText('Time in rank')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Rank benchmark' }))
    expect(screen.getAllByRole('option').map(o => o.textContent)).toEqual(['Aim', 'Track'])
    fireEvent.change(screen.getByPlaceholderText('Search...'), { target: { value: 'tra' } })
    await act(async () => { fireEvent.click(screen.getByRole('option', { name: 'Track' })) })
    expect(api.getBenchmarkProgress).toHaveBeenLastCalledWith(2)
    fireEvent.click(screen.getByRole('tab', { name: 'Timeline' }))
    expect(screen.getByText(/ending Gold Complete/)).toBeTruthy()
    fireEvent.change(screen.getByLabelText('End date'), { target: { value: '2026-10-23' } })
    expect(screen.getByText(/ending Silver/)).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: 'Summary' }))
    const gold = screen.getByText('Gold').closest('tr')!
    expect(Array.from(gold.cells, c => c.textContent)).toEqual(['Gold', 'Oct 24, 2026', '+1h', '1h 30m', '5m'])
    expect(screen.getByText('Gold Complete').closest('tr')?.textContent).toContain('Gold CompleteHighest')
    cleanup()
    await renderPage()
    expect(api.getBenchmarkProgress).toHaveBeenLastCalledWith(2)
  })

  it('scores the selected difficulty and says when only Complete ranks are available', async () => {
    const rankColors = { Silver: '', Gold: '' }
    const difficulties = ['Intermediate', 'Advanced'].map((difficultyName, i) => ({ difficultyName, kovaaksBenchmarkId: i + 1, rankColors }))
    api.getBenchmarks.mockResolvedValue([
      { benchmarkName: 'Energy', abbreviation: 'VT', rankCalculation: 'generic-energy', difficulties },
      { benchmarkName: 'Strict', abbreviation: 'VT', rankCalculation: 'complete', difficulties },
    ])
    api.getFavoriteBenchmarks.mockResolvedValue(['VT-Energy', 'VT-Strict'])
    api.getBenchmarkProgress.mockResolvedValue({
      ranks: [{ name: 'Silver' }, { name: 'Gold' }],
      categories: [{ name: 'Aim', groups: [
        { scenarios: [{ name: 'Long One', thresholds: [0, 30, 50] }] },
        { scenarios: [{ name: 'Short One', thresholds: [0, 10, 20] }] },
      ] }],
    })
    // Worth 50 and 175 on Intermediate, but 250 and 375 on Advanced.
    api.getTrainingStats.mockResolvedValue({ ...stats, records: [
      { scenario: 'Long One', date: '2026-10-23', score: 20, seconds: 1800 },
      { scenario: 'Short One', date: '2026-10-24', score: 17.5, seconds: 5400 },
    ] })
    await renderPage()
    expect(screen.queryByText('Silver')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Difficulty' }))
    await act(async () => { fireEvent.click(screen.getByRole('option', { name: 'Advanced' })) })
    expect(screen.getByText('Silver').closest('tr')?.textContent).toContain('SilverHighest')
    expect(screen.getByText(/Rank uses the benchmark’s scoring rules/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Rank benchmark' }))
    await act(async () => { fireEvent.click(screen.getByRole('option', { name: 'Strict' })) })
    expect(screen.getByText(/Only Complete ranks are available for this benchmark/)).toBeTruthy()
  })

  it('opens the current benchmark even outside favorites and keeps Stats overrides local', async () => {
    api.getBenchmarks.mockResolvedValue(['Aim', 'Track'].map((benchmarkName, i) => ({
      benchmarkName, abbreviation: 'VT', difficulties: [{ difficultyName: 'Easy', kovaaksBenchmarkId: i + 1 }],
    })))
    api.getFavoriteBenchmarks.mockResolvedValue(['VT-Aim'])
    api.getBenchmarkProgress.mockResolvedValue({ ranks: [] })
    const { result } = renderHook(() => useUIState<string | null>('global:openBenchmark', null))
    act(() => result.current[1]('VT-Track'))
    await renderPage()
    expect(api.getBenchmarkProgress).toHaveBeenLastCalledWith(2)
    fireEvent.click(screen.getByRole('button', { name: 'Rank benchmark' }))
    await act(async () => { fireEvent.click(screen.getByRole('option', { name: 'Aim' })) })
    expect(api.getBenchmarkProgress).toHaveBeenLastCalledWith(1)
    expect(result.current[0]).toBe('VT-Track')
    cleanup()
    await renderPage()
    expect(api.getBenchmarkProgress).toHaveBeenLastCalledWith(2)
    act(() => result.current[1](null))
  })

  it('refreshes once after a burst of new runs', async () => {
    await renderPage()
    api.getTrainingStats.mockResolvedValue({ ...stats, days: [...stats.days, { date: '2026-10-25', runs: 1, seconds: 3600 }] })
    await act(async () => {
      for (let i = 0; i < 50; i++) events.get('scenario:added')!()
      await vi.runOnlyPendingTimersAsync()
    })
    expect(api.getTrainingStats).toHaveBeenCalledTimes(2)
    expect(tileValue('Total time')).toBe('2h 37m')
  })

  it('explains an unreadable folder, an empty one and skipped files', async () => {
    api.getTrainingStats.mockRejectedValue('open C:\\stats: not found')
    await renderPage()
    expect(screen.getByText(/Couldn't read your stats folder.*not found/)).toBeTruthy()
    cleanup()
    api.getTrainingStats.mockResolvedValue({ scenarios: [], days: [], skippedFiles: 2 })
    await renderPage()
    expect(screen.getByText(/No runs yet.*2 stats files couldn't be read/)).toBeTruthy()
  })
})
