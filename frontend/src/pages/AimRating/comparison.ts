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

// Keep the displayed progress below a target until the user reaches it.
export function progressPercent(fraction: number): string {
  const bounded = Math.min(1, Math.max(0, fraction))
  return formatNumber(Math.floor(bounded * 1000 + 1e-9) / 10, 1) + '%'
}

export type Period = 7 | 14 | 28 | 90 | 'all'

// The first close is the reference point. Its changes belong to the previous period.
export function compareRating(history: readonly RatingDay[], period: Period) {
  const days = history.slice(period === 'all' ? 0 : -period - 1)
  if (!days.length) return null
  const first = days[0]
  const last = days[days.length - 1]
  const previous = period === 'all' ? undefined : history[history.length - 1 - 2 * period]
  const totals = new Map<string, Map<string, RatingChange>>()
  for (const day of days.slice(1)) {
    for (const change of day.changes) {
      const members = totals.get(change.family) ?? new Map<string, RatingChange>()
      // Early scoring evidence can differ from the final classification.
      // Keep scores and seconds in separate rows across calibration.
      const key = change.mode + change.name
      const prior = members.get(key)
      members.set(key, prior ? {
        ...change, before: prior.before, points: prior.points + change.points,
        familyPoints: prior.familyPoints + change.familyPoints,
      } : change)
      totals.set(change.family, members)
    }
  }
  const families = Array.from(totals, ([family, members]) => {
    const scenarios = Array.from(members.values(), change => {
      const { before, after, mode } = change
      const percent = 100 * ((mode === 'decay' ? before / after : after / before) - 1)
      return { ...change, percent }
    }).sort((a, b) => Math.abs(b.points) - Math.abs(a.points))
    // Opening shares can change every day, including for inactive siblings.
    // Compound the within-family changes and keep the actual rating impact separate.
    const percent = performancePercent(scenarios.reduce((sum, s) => sum + s.familyPoints, 0))
    const points = scenarios.reduce((sum, s) => sum + s.points, 0)
    return { family, percent, points, scenarios }
  }).sort((a, b) => Math.abs(b.points) - Math.abs(a.points))
  const points = last.rating - first.rating
  return {
    first, last, days, points, percent: performancePercent(points), families,
    improved: families.filter(f => f.percent > 0).length,
    previousPoints: previous ? first.rating - previous.rating : null,
  }
}

export type Comparison = NonNullable<ReturnType<typeof compareRating>>
