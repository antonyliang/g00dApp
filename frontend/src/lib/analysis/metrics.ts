import type { Session } from '../../types/domain';
import type { ScenarioRecord } from '../../types/ipc';
import { getDatePlayed, getScenarioName } from '../utils';

export type MetricsSeries = { score: number[]; acc: number[]; ttk: number[] }

/**
 * Group runs by scenario name, collecting arrays for score, accuracy (%), and Real Avg TTK.
 * Runs are assumed newest-first coming in; resulting arrays are also newest-first.
 */
export function groupByScenario(items: ScenarioRecord[]): Map<string, MetricsSeries> {
  const m = new Map<string, MetricsSeries>()
  for (const it of items) {
    const name = getScenarioName(it)
    const score = Number(it.stats['Score'] ?? 0)
    const accRaw = Number(it.stats['Accuracy'] ?? 0) // 0..1
    const acc = Number.isFinite(accRaw) ? accRaw * 100 : 0
    const ttk = Number(it.stats['Real Avg TTK'] ?? NaN)
    const prev = m.get(name) ?? { score: [], acc: [], ttk: [] }
    prev.score.push(Number.isFinite(score) ? score : 0)
    prev.acc.push(Number.isFinite(acc) ? acc : 0)
    prev.ttk.push(Number.isFinite(ttk) ? ttk : 0)
    m.set(name, prev)
  }
  return m
}

/**
 * Compute per-session averages for a given scenario name (newest-first by session).
 */
export function computeSessionAverages(sessions: Session[], scenarioName: string): MetricsSeries {
  const score: number[] = []
  const acc: number[] = []
  const ttk: number[] = []
  for (const sess of sessions) {
    const items = sess.items.filter(it => getScenarioName(it) === scenarioName)
    if (items.length === 0) continue
    let sSum = 0, aSum = 0, tSum = 0
    for (const it of items) {
      const s = Number(it.stats['Score'] ?? 0)
      const a01 = Number(it.stats['Accuracy'] ?? 0)
      const t = Number(it.stats['Real Avg TTK'] ?? NaN)
      sSum += Number.isFinite(s) ? s : 0
      aSum += Number.isFinite(a01) ? a01 * 100 : 0
      tSum += Number.isFinite(t) ? t : 0
    }
    const n = items.length
    score.push(sSum / n)
    acc.push(aSum / n)
    ttk.push(tSum / n)
  }
  return { score, acc, ttk }
}

/**
 * Count plays per calendar day for a scenario over the last `days` days (inclusive of today).
 * Returns oldest->newest aligned arrays of day labels (M/D) and run counts.
 */
export function playsPerDay(items: ScenarioRecord[], scenarioName: string, days: number, nowMs: number): { labels: string[]; counts: number[] } {
  if (!Number.isFinite(days) || days < 1 || !Number.isFinite(nowMs)) return { labels: [], counts: [] }
  const count = Math.floor(days)
  const start = new Date(nowMs)
  start.setHours(0, 0, 0, 0)
  start.setDate(start.getDate() - count + 1)
  const dates = Array.from({ length: count }, (_, i) => {
    const date = new Date(start)
    date.setDate(date.getDate() + i)
    return date
  })
  const dateKey = (date: Date) => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`
  const indexByDate = new Map(dates.map((date, i) => [dateKey(date), i]))
  const counts = new Array<number>(count).fill(0)
  for (const item of items) {
    if (getScenarioName(item) !== scenarioName) continue
    const timestamp = Date.parse(getDatePlayed(item.stats))
    if (!Number.isFinite(timestamp)) continue
    const index = indexByDate.get(dateKey(new Date(timestamp)))
    if (index != null) counts[index]++
  }
  return { labels: dates.map(date => `${date.getMonth() + 1}/${date.getDate()}`), counts }
}

/**
 * Build chart-ready series from newest-first arrays: returns oldest->newest labels and reversed data arrays.
 */
export function buildChartSeries(series: MetricsSeries): { labels: string[]; score: number[]; acc: number[]; ttk: number[] } {
  const labels = series.score.map((_, i) => `#${i + 1}`)
  return {
    labels,
    score: [...series.score].reverse(),
    acc: [...series.acc].reverse(),
    ttk: [...series.ttk].reverse(),
  }
}
