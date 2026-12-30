import type { RatingChange, RatingDay } from '../../lib/analysis/aimRating'
import { formatNumber } from '../../lib/utils'

export function performancePercent(points: number): number {
  return Math.expm1(points * Math.LN2 / 1000) * 100
}

export function signed(value: number, decimals = 2): string {
  if (value === 0) return '0'
  const sign = value > 0 ? '+' : '−'
  const magnitude = formatNumber(Math.abs(value), decimals)
  return sign + (magnitude === '0' ? '<' + formatNumber(10 ** -decimals, decimals) : magnitude)
}

export type Period = 7 | 14 | 28 | 90 | 'all'

// The first close is the reference point. Its changes belong to the previous period.
export function compareRating(history: readonly RatingDay[], period: Period) {
  const days = history.slice(period === 'all' ? 0 : -period - 1)
  if (!days.length) return null
  const first = days[0]
  const last = days[days.length - 1]
  const previous = period === 'all' ? undefined : history[history.length - 1 - 2 * period]
  const totals = new Map<string, RatingChange>()
  for (const day of days.slice(1)) {
    for (const change of day.changes) {
      const prior = totals.get(change.name)
      totals.set(change.name, prior ? {
        ...change, before: prior.before, points: prior.points + change.points,
      } : change)
    }
  }
  const scenarios = [...totals.values()].map(change => {
    const { before, after, mode } = change
    const percent = 100 * ((mode === 'decay' ? before / after : after / before) - 1)
    return { ...change, percent }
  }).sort((a, b) => Math.abs(b.points) - Math.abs(a.points))
  const points = last.rating - first.rating
  return {
    first, last, days, points, percent: performancePercent(points), scenarios,
    improved: scenarios.filter(s => s.percent > 0).length,
    previousPoints: previous ? first.rating - previous.rating : null,
  }
}

export type Comparison = NonNullable<ReturnType<typeof compareRating>>
