import { linreg, mean } from '../../lib/analysis/scenario-stats'

/** Mean of the latest `lastPct`% of plays minus the mean of the first `firstPct`%. Values are newest first. */
export function windowDelta(values: readonly number[], firstPct: number, lastPct: number): number {
  if (!values.length) return 0
  const size = (pct: number) => Math.max(1, Math.floor((pct / 100) * values.length))
  return mean(values.slice(0, size(lastPct))) - mean(values.slice(-size(firstPct)))
}

/** Per-play slope of a best-fit line, from newest-first values. Missing values count as zero. */
export function trendSlope(values: readonly number[]): number {
  const oldestFirst = [...values].reverse().map(value => Number.isFinite(value) ? value : 0)
  return linreg(oldestFirst.map((_, i) => i + 1), oldestFirst).b
}
