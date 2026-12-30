import { expect, it } from 'vitest'
import { compareRating, performancePercent, signed } from './comparison'
import type { RatingDay } from '../../lib/analysis/aimRating'

it('converts point differences to changes on a multiplicative scale', () => {
  expect(performancePercent(40)).toBeCloseTo(2.811, 3)
  expect(performancePercent(1000)).toBeCloseTo(100)
  expect(performancePercent(-1000)).toBeCloseTo(-50)
  expect(signed(performancePercent(40))).toBe('+2.81')
  expect(signed(-0.0001)).toBe('−<0.01')
  expect(signed(0)).toBe('0')
})

it('compares exactly two weeks of closes, excluding opening-day gains, and keeps actual daily point weights', () => {
  const days: RatingDay[] = Array.from({length: 29}, (_, i) => ({
    date: '2026-01-' + String(i+1).padStart(2, '0'), rating: i < 14 ? 1100 : i < 15 ? 1110 : i < 28 ? 1135 : 1150, changes: [],
  }))
  days[14].changes = [{ name: 'Excluded', before: 1, after: 2, mode: 'raw', points: 10 }]
  days[15].changes = [{ name: 'Click', before: 100, after: 200, mode: 'raw', points: 25 }]
  days[28].changes = [
    { name: 'Click', before: 200, after: 110, mode: 'raw', points: -5 },
    { name: 'Air', before: 60, after: 50, mode: 'decay', points: 20 },
  ]
  const result = compareRating(days, 14)!
  expect(result.days).toHaveLength(15)
  expect(result.points).toBe(40)
  expect(result.previousPoints).toBe(10)
  expect(result.improved).toBe(2)
  expect(result.scenarios).toMatchObject([
    { name: 'Click', points: 20, before: 100, after: 110, percent: expect.closeTo(10) },
    { name: 'Air', points: 20, percent: expect.closeTo(20) },
  ])
  expect(compareRating(days, 'all')?.points).toBe(50)
})

it('handles missing history, a new baseline and partial periods without inventing earlier ratings', () => {
  expect(compareRating([], 7)).toBeNull()
  expect(compareRating([{ date: '2026-02-01', rating: 1000, changes: [] }], 7))
    .toMatchObject({ previousPoints: null, points: 0, scenarios: [] })
})
