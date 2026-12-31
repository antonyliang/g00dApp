// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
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
  expect(screen.getByText(/No qualified scenarios updated/)).toBeTruthy()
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
