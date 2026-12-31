import type { Session } from '../../types/domain';
import type { ScenarioRecord } from '../../types/ipc';
import { mean } from './scenario-stats';
import { localDateKey } from './training';
import { getDatePlayed, getScenarioName } from '../utils';

export type MetricsSeries = { score: number[]; acc: number[]; ttk: number[] }

const orZero = (value: number): number => Number.isFinite(value) ? value : 0

/** Series over runs, in the order given. Accuracy is a percentage. Missing values count as zero. */
function seriesOf(runs: readonly ScenarioRecord[]): MetricsSeries {
  return {
    score: runs.map(run => orZero(Number(run.stats['Score'] ?? 0))),
    acc: runs.map(run => orZero(Number(run.stats['Accuracy'] ?? 0)) * 100),
    ttk: runs.map(run => orZero(Number(run.stats['Real Avg TTK'] ?? 0))),
  }
}

/** Metrics by scenario name. Both the runs and the resulting arrays are newest first. */
export function groupByScenario(items: readonly ScenarioRecord[]): Map<string, MetricsSeries> {
  const runs = new Map<string, ScenarioRecord[]>()
  for (const item of items) {
    const name = getScenarioName(item)
    const group = runs.get(name)
    if (group) group.push(item)
    else runs.set(name, [item])
  }
  return new Map(Array.from(runs, ([name, group]) => [name, seriesOf(group)]))
}

/** One average per session that played the scenario, newest session first. */
export function computeSessionAverages(sessions: readonly Session[], scenarioName: string): MetricsSeries {
  const perSession = sessions
    .map(session => session.items.filter(item => getScenarioName(item) === scenarioName))
    .filter(runs => runs.length > 0)
    .map(seriesOf)
  return {
    score: perSession.map(series => mean(series.score)),
    acc: perSession.map(series => mean(series.acc)),
    ttk: perSession.map(series => mean(series.ttk)),
  }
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
  const indexByDate = new Map(dates.map((date, i) => [localDateKey(date.getTime()), i]))
  const counts = new Array<number>(count).fill(0)
  for (const item of items) {
    if (getScenarioName(item) !== scenarioName) continue
    const timestamp = Date.parse(getDatePlayed(item.stats))
    if (!Number.isFinite(timestamp)) continue
    const index = indexByDate.get(localDateKey(timestamp))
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
