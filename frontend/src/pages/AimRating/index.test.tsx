// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useSearchParams } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { ReviewLayout } from '../../components/layout/ReviewLayout'
import { useRatingRuns } from '../../hooks/useRatingRuns'
import { AimRatingPage } from './index'

vi.mock('../../hooks/useRatingRuns', () => ({ useRatingRuns: vi.fn() }))
vi.mock('../../hooks/useNow', () => ({ useNow: () => new Date(2026, 0, 21, 12).getTime() }))
vi.mock('./RatingChart', () => ({ RatingChart: () => null }))
afterEach(cleanup)

function SelectedScenario() {
  const [params] = useSearchParams()
  return <h2>{params.get('scenario')}</h2>
}

function openRating() {
  render(<MemoryRouter initialEntries={['/aim-rating']}>
    <Routes>
      <Route element={<ReviewLayout />}>
        <Route path="aim-rating" element={<AimRatingPage />} />
        <Route path="scenarios" element={<SelectedScenario />} />
      </Route>
    </Routes>
  </MemoryRouter>)
}

it('explains baseline progress and omits the unfinished day', () => {
  vi.mocked(useRatingRuns).mockReturnValue({ runs: [
    { name: 'Tracking', date: '2026-01-20 11:00:00', score: 100 },
    { name: 'Tracking', date: '2026-01-21 11:00:00', score: 200 },
  ], error: null })
  openRating()
  expect(screen.getByText('0 of 10 families qualified')).toBeTruthy()
  expect(screen.getByText('Familiarization · 1 / 40')).toBeTruthy()
  expect(screen.queryByText('1,000')).toBeNull()
})

it('shows the meaning of a 40-point fortnight, changes periods and opens the contributing scenario', () => {
  // One of ten equally weighted scenarios improves by a factor of 2^0.4.
  const runs = Array.from({ length: 10 }, (_, i) => Array.from({ length: 120 }, (_, j) => ({
    name: i === 0 ? 'Aim + A&B' : 'Peer ' + i,
    date: '2026-01-' + String(j < 40 ? 1 : 2 + Math.floor((j - 40) / 8)).padStart(2, '0') + ' 12:00:00',
    score: j >= 80 && i === 0 ? 100 * 2 ** 0.4 : 100,
  }))).flat()
  vi.mocked(useRatingRuns).mockReturnValue({ runs, error: null })
  openRating()
  expect(screen.getByRole('link', { name: 'Aim Rating' }).getAttribute('aria-current')).toBe('page')
  expect(screen.getByText(/Personal baseline of 1,000 on/)).toBeTruthy()
  expect(screen.queryByText(/Benchmark context|Closest benchmark medians/i)).toBeNull()
  expect(screen.getByText('+40 pts')).toBeTruthy()
  expect(screen.getByText('+2.81%')).toBeTruthy()
  expect(screen.getByText('1,028.11')).toBeTruthy()
  expect(screen.getByText('1 of 10 updated')).toBeTruthy()
  fireEvent.click(screen.getByText('7 days'))
  expect(screen.getByText('0 pts')).toBeTruthy()
  expect(screen.getByText(/No qualified families updated/)).toBeTruthy()
  fireEvent.click(screen.getByText('All time'))
  fireEvent.click(screen.getByRole('link', { name: 'Aim + A&B' }))
  expect(screen.getByRole('heading', { name: 'Aim + A&B' })).toBeTruthy()
})


it('uses the saved dictionary when counting families and excludes their other variants from pending families', () => {
  const runs = Array.from({ length: 80 }, (_, i) => ({
    name: 'Tracking', score: 100, date: '2026-01-0' + (i < 40 ? 1 : 2 + Math.floor((i - 40) / 8)) + ' 11:00:00',
  }))
  vi.mocked(useRatingRuns).mockReturnValue({ runs: [...runs,
    { name: 'Tracking Giant', score: 110, date: '2026-01-19 11:00:00' },
  ], error: null })
  localStorage.setItem('aimRating:scenarioModifiers:v1', JSON.stringify({ extras: ['giant'], updatedAt: '2026-01-19' }))
  try {
    openRating()
    expect(screen.getByText('1 of 10 families qualified')).toBeTruthy()
    expect(screen.queryByText('Tracking Giant')).toBeNull()
  } finally {
    localStorage.clear()
  }
})

it('shows provisional progress alongside the strict qualification breakdown', () => {
  const runs = ['Click', 'Track', 'Switch'].flatMap(name =>
    Array.from({ length: 13 }, (_, i) => ({
      name, score: 100, date: i < 5 ? '2026-01-19 11:00:00' : '2026-01-20 11:00:00',
    })))
  vi.mocked(useRatingRuns).mockReturnValue({ runs, error: null })
  openRating()
  expect(screen.getByText('Provisional')).toBeTruthy()
  expect(screen.queryByText('Overall confidence')).toBeNull()
  expect(screen.queryByText('Peak rating')).toBeNull()
  expect(screen.getByText('0 of 10 families qualified')).toBeTruthy()
  expect(screen.getByText('Closest to qualifying')).toBeTruthy()
  expect(screen.queryByText(/Personal baseline of/)).toBeNull()
})

it('includes gains through calibration exactly once when early history is selected', () => {
  const runs = Array.from({ length: 10 }, (_, i) => Array.from({ length: 80 }, (_, j) => ({
    name: 'Family ' + i,
    date: '2026-01-0' + (j < 40 ? 1 : 2 + Math.floor((j - 40) / 8)) + ' 12:00:00',
    score: j >= 72 ? 200 : 100,
  }))).flat()
  vi.mocked(useRatingRuns).mockReturnValue({ runs, error: null })
  openRating()
  fireEvent.click(screen.getByText('All time'))
  expect(screen.getByText('0 pts')).toBeTruthy()
  const toggle = screen.getByLabelText('Include provisional history')
  fireEvent.click(toggle)
  expect(screen.getByText('10 of 10 updated')).toBeTruthy()
  expect(screen.getByText(/Personal baseline of 1,000 on/)).toBeTruthy()
  fireEvent.click(toggle)
  expect(screen.getByText('0 pts')).toBeTruthy()
})

it('counts a family once and expands it into updated and idle variants while singletons link directly', () => {
  const runs = ['BeanTS', 'BeanTS Larger', 'Pasu', 'Track'].flatMap(name =>
    Array.from({ length: 21 }, (_, i) => ({
      name, date: '2026-01-' + (i < 5 ? 18 : i < 13 ? 19 : 20) + ' 11:00:00',
      score: i >= 13 && name.startsWith('BeanTS') ? 200 : 100,
    })))
  vi.mocked(useRatingRuns).mockReturnValue({ runs: [...runs,
    { name: 'BeanTS Small', date: '2026-01-20 11:00:00', score: 110 },
  ], error: null })
  openRating()
  expect(screen.getByText('Families improved')).toBeTruthy()
  expect(screen.getByText('1 of 3 updated')).toBeTruthy()
  const table = within(screen.getByRole('region', { name: 'Family contributions' }))
  const toggle = table.getByRole('button', { name: 'BeanTS' })
  expect(table.getAllByRole('button')).toHaveLength(1)
  expect(table.getByRole('link', { name: 'Pasu' })).toBeTruthy()
  expect(table.queryByRole('link', { name: 'BeanTS Larger' })).toBeNull()
  expect(table.getAllByRole('row')[1].textContent).toContain('BeanTS3')
  fireEvent.click(toggle)
  expect(toggle.getAttribute('aria-expanded')).toBe('true')
  expect(table.getByRole('link', { name: 'BeanTS Small' }).closest('tr')?.textContent).toContain('No rating update')
  const detail = table.getByRole('link', { name: 'BeanTS Larger' }).closest('tr')!
  expect(within(detail).getByText('100')).toBeTruthy()
  expect(within(detail).getByText('150.58')).toBeTruthy()
  fireEvent.click(toggle)
  expect(table.queryByRole('link', { name: 'BeanTS Larger' })).toBeNull()
})

const established = Array.from({ length: 10 }, (_, i) => Array.from({ length: 80 }, (_, j) => ({
  name: 'Family ' + i, score: 100,
  date: '2025-11-' + (j < 40 ? 18 : 19 + Math.floor((j - 40) / 8)) + ' 12:00:00',
}))).flat()

it('keeps the last rating visible during a long break without claiming a decline', () => {
  vi.mocked(useRatingRuns).mockReturnValue({ runs: established, error: null })
  openRating()
  expect(screen.getByText('Recalibrating')).toBeTruthy()
  expect(screen.getByText('Overall confidence').textContent).toContain('50%')
  expect(screen.getByText('Peak rating').textContent).toContain('1,000')
  const summary = within(screen.getByRole('region', { name: 'Return to training' }))
  expect(summary.getByText('Pre-break rating').textContent).toContain('1,000')
  expect(summary.getByText('Rated days 0 (target 3)')).toBeTruthy()
  expect(summary.queryByText(/regained|pts vs/)).toBeNull()
})

it('explains why high confidence alone does not finish recalibration', () => {
  const returned = Array.from({ length: 10 }, (_, i) => Array.from({ length: 8 }, () => ({
    name: 'Family ' + i, score: 100, date: '2026-01-20 10:00:00',
  }))).flat()
  vi.mocked(useRatingRuns).mockReturnValue({ runs: [...established, ...returned], error: null })
  openRating()
  expect(screen.getByText('Recalibrating')).toBeTruthy()
  expect(screen.getByText('Overall confidence').textContent).toContain('100%')
  expect(screen.getByText('Rated days 1 (target 3)')).toBeTruthy()
  expect(screen.getByText('Profile coverage 100% (target 60%)')).toBeTruthy()
  expect(screen.queryByText(/of lost points regained/)).toBeNull()
})

function openReturnHistory(finalScore: number) {
  const returned = Array.from({ length: 10 }, (_, i) => Array.from({ length: 80 }, (_, j) => ({
    name: 'Family ' + i, score: j < 40 ? 80 : finalScore,
    date: '2026-01-' + (11 + Math.floor(j / 8)) + ' 12:00:00',
  }))).flat()
  vi.mocked(useRatingRuns).mockReturnValue({ runs: [...established, ...returned], error: null })
  openRating()
}

it('keeps recovery from the post-break low separate from the comparison period after recalibration', () => {
  openReturnHistory(90)
  expect(screen.getByText('Calibrated')).toBeTruthy()
  const summary = within(screen.getByRole('region', { name: 'Return to training' }))
  expect(summary.getByText('Returned Jan 11, 2026')).toBeTruthy()
  expect(summary.getByText('−152 pts vs. pre-break')).toBeTruthy()
  expect(summary.getByText(/pts since the low/)).toBeTruthy()
  expect(summary.getByText('52.7% of lost points regained')).toBeTruthy()
  fireEvent.click(screen.getByText('7 days'))
  expect(summary.getByText('52.7% of lost points regained')).toBeTruthy()
  expect(summary.queryByText('Recalibration targets')).toBeNull()
})

it('keeps the recovery milestone after passing the pre-break rating', () => {
  openReturnHistory(110)
  const summary = within(screen.getByRole('region', { name: 'Return to training' }))
  expect(summary.getByText(/Pre-break rating regained Jan/)).toBeTruthy()
  expect(summary.queryByText(/of lost points regained|pts vs. pre-break/)).toBeNull()
})
