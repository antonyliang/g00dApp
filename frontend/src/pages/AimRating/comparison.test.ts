import { expect, it } from 'vitest'
import { compareRating, performancePercent, progressPercent, signed } from './comparison'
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
  days[14].changes = [{ name: 'Excluded', family: 'excluded', familyPoints: 1000, before: 1, after: 2, mode: 'raw', points: 10 }]
  days[15].changes = [{ name: 'Click', family: 'click', familyPoints: 1000, before: 100, after: 200, mode: 'raw', points: 25 }]
  days[28].changes = [
    { name: 'Click', family: 'click', familyPoints: 1000 * Math.log2(0.55), before: 200, after: 110, mode: 'raw', points: -5 },
    { name: 'Air', family: 'air', familyPoints: 1000 * Math.log2(1.2), before: 60, after: 50, mode: 'decay', points: 20 },
  ]
  const result = compareRating(days, 14)!
  expect(result.days).toHaveLength(15)
  expect(result.points).toBe(40)
  expect(result.previousPoints).toBe(10)
  expect(result.improved).toBe(2)
  expect(result.families.flatMap(f => f.scenarios)).toMatchObject([
    { name: 'Click', points: 20, before: 100, after: 110, percent: expect.closeTo(10) },
    { name: 'Air', points: 20, percent: expect.closeTo(20) },
  ])
  expect(compareRating(days, 'all')?.points).toBe(50)
})

it('handles missing history, a new baseline and partial periods without inventing earlier ratings', () => {
  expect(compareRating([], 7)).toBeNull()
  expect(compareRating([{ date: '2026-02-01', rating: 1000, changes: [] }], 7))
    .toMatchObject({ previousPoints: null, points: 0, families: [] })
})

it('keeps provisional scores separate from calibrated times for a reclassified variant', () => {
  const comparison = compareRating([
    { date: '2026-01-01', rating: 990, changes: [] },
    { date: '2026-01-02', rating: 1000, changes: [
      { name: 'Air', family: 'air', familyPoints: 1000 * Math.log2(1.1), mode: 'raw', before: 800, after: 880, points: 10 },
    ] },
    { date: '2026-01-03', rating: 1020, changes: [
      { name: 'Air', family: 'air', familyPoints: 1000 * Math.log2(1.2), mode: 'decay', before: 60, after: 50, points: 20 },
    ] },
  ], 'all')
  expect(comparison?.improved).toBe(1)
  expect(comparison?.families).toMatchObject([{ family: 'air', points: 30, percent: expect.closeTo(32) }])
  expect(comparison?.families[0].scenarios).toMatchObject([
    { mode: 'decay', percent: expect.closeTo(20) },
    { mode: 'raw', percent: expect.closeTo(10) },
  ])
})

it('compounds daily family changes with their opening shares and ranks by actual rating impact', () => {
  const result = compareRating([
    { date: '2026-01-01', rating: 1000, changes: [] },
    { date: '2026-01-02', rating: 1050, changes: [
      { name: 'A', family: 'focus', familyPoints: 500, mode: 'raw', before: 100, after: 200, points: 50 },
    ] },
    { date: '2026-01-03', rating: 985, changes: [
      { name: 'A', family: 'focus', familyPoints: -250, mode: 'raw', before: 200, after: 100, points: -25 },
      { name: 'B', family: 'focus', familyPoints: 250, mode: 'decay', before: 60, after: 30, points: 25 },
      { name: 'C', family: 'focus', familyPoints: 250, mode: 'raw', before: 100, after: 200, points: 25 },
      { name: 'D', family: 'other', familyPoints: -1000, mode: 'raw', before: 100, after: 50, points: -90 },
    ] },
  ], 'all')!
  expect(result.improved).toBe(1)
  expect(result.families.reduce((sum, family) => sum + family.points, 0)).toBeCloseTo(result.points)
  expect(result.families).toMatchObject([
    { family: 'other', percent: expect.closeTo(-50), points: -90 },
    { family: 'focus', percent: expect.closeTo(100 * (2 ** 0.75 - 1)), points: 75, scenarios: [
      { name: 'A', points: 25, percent: 0 }, { name: 'B', points: 25, percent: 100 }, { name: 'C', points: 25, percent: 100 },
    ] },
  ])
})

it('keeps progress below a threshold until reached and caps recovered points at full recovery', () => {
  expect(progressPercent(0.79999)).toBe('79.9%')
  expect(progressPercent(0.8)).toBe('80%')
  expect(progressPercent(0.6)).toBe('60%')
  expect(progressPercent(1.3)).toBe('100%')
})
