import type { ScenarioRecord } from '../../types/ipc'
import { CHART_DECIMALS } from '../constants'
import { getScenarioName } from '../utils'

export type SensitivityMetric = 'score' | 'acc' | 'ttk'
export type SensitivityPoint = { x: number; y: number; i: number }
type SensitivityCount = { cm360: number; count: number }
type SensitivitySeries = { points: SensitivityPoint[]; counts: SensitivityCount[]; rawXMin: number; rawXMax: number }

// Match formatNumber's display rounding, with grouping disabled for numeric chart positions.
const sensitivityPrecision = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: CHART_DECIMALS.sensTooltip,
  useGrouping: false,
})

function numericStat(value: unknown): number {
  if (typeof value === 'number') return value
  return typeof value === 'string' && value.trim() ? Number(value) : NaN
}

/** Inputs are newest first; recency indices survive the sensitivity sort used for chart lookup. */
export function buildSensitivitySeries(items: readonly ScenarioRecord[], scenarioName: string, metric: SensitivityMetric): SensitivitySeries {
  const metricKey = { score: 'Score', acc: 'Accuracy', ttk: 'Real Avg TTK' }[metric]
  const multiplier = metric === 'acc' ? 100 : 1
  const points: SensitivityPoint[] = []
  const countBySens = new Map<number, number>()
  let rawXMin = Infinity
  let rawXMax = 0

  for (const item of items) {
    if (getScenarioName(item) !== scenarioName) continue
    const x = numericStat(item.stats['cm/360'])
    if (!Number.isFinite(x) || x <= 0) continue

    const cm360 = Number(sensitivityPrecision.format(x))
    countBySens.set(cm360, (countBySens.get(cm360) ?? 0) + 1)
    rawXMin = Math.min(rawXMin, x)
    rawXMax = Math.max(rawXMax, x)

    const y = numericStat(item.stats[metricKey]) * multiplier
    if (Number.isFinite(y)) points.push({ x, y, i: points.length })
  }

  return {
    points: points.sort((a, b) => a.x - b.x || a.i - b.i),
    counts: Array.from(countBySens, ([cm360, count]) => ({ cm360, count })).sort((a, b) => a.cm360 - b.cm360),
    rawXMin: countBySens.size ? rawXMin : 0,
    rawXMax,
  }
}

/** Exact data identity for the canvas remount required by the mixed chart. */
export function sensitivityChartKey(scenarioName: string, metric: SensitivityMetric, series: SensitivitySeries): string {
  const { points, counts } = series
  return JSON.stringify([scenarioName, metric, points.map(({ x, y, i }) => [x, y, i]), counts.map(({ cm360, count }) => [cm360, count])])
}

/** Newest-to-oldest gradient, shared by point fill and border colors. */
export function sensitivityPointColors(
  index: number,
  maxIndex: number,
  newest: readonly [number, number, number],
  oldest: readonly [number, number, number],
): { fill: string; border: string } {
  const t = maxIndex > 0 ? Math.max(0, Math.min(1, index / maxIndex)) : 0
  const rgb = newest.map((value, i) => Math.round(value + (oldest[i] - value) * t)).join(', ')
  return { fill: `rgba(${rgb}, ${0.8 + (0.45 - 0.8) * t})`, border: `rgba(${rgb}, ${0.95 + (0.7 - 0.95) * t})` }
}
