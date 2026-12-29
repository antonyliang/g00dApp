import { rankZoneBands } from '../benchmarks/rankZones'
import type { RankDef } from '../../types/ipc'
import type { ScenarioRun, TrackedProgress } from './tracker'

/** The foreground target follows the first unfinished sensitivity in menu order.
 * Count individual plays, never extra runs or the number of sensitivity rows. */
export function scenarioSummary({ goals }: TrackedProgress) {
  return {
    targets: [...new Set(goals.map(g => g.threshold).filter((t): t is number => t != null))],
    current: goals.find(g => !g.complete) ?? goals[0],
    qualified: goals.reduce((sum, g) => sum + g.qualified, 0),
    required: goals.reduce((sum, g) => sum + g.goal.required, 0),
  }
}

export type HistoryRanks = { ranks: RankDef[]; thresholds: number[]; label: string }

/** Records arrive in two streams (disk and live). Sort a copy, and show the
 * latest twelve from left to right. Scale the plot to include the goal line. */
export function recentPlot(runs: readonly ScenarioRun[], target: number | null, overlay?: HistoryRanks) {
  const latest = [...runs].sort((a, b) => a.ts - b.ts).slice(-12)
  const values = latest.map(run => run.score)
  if (target != null) values.push(target)
  const low = Math.min(...values)
  const high = Math.max(...values)
  const y = (value: number) => high === low ? 75 - (value - low) * 60 : 135 - 120 * ((value - low) / (high - low))
  return {
    bands: !latest.length || !overlay ? [] : rankZoneBands(overlay.ranks.length, overlay.thresholds).flatMap((band, i) => {
      if (!band) return []
      const top = band.end == null ? 0 : Math.max(0, y(band.end))
      const height = Math.min(150, y(band.start)) - top
      return height > 0 ? [{ ...overlay.ranks[i], start: band.start, top, height }] : []
    }),
    ticks: !latest.length ? [] : (high === low ? [high] : [high, (high + low) / 2, low])
      .map(score => ({ score, y: y(score) })),
    targetY: target == null ? null : y(target),
    points: latest.map((run, i) => ({ run, x: latest.length === 1 ? 330 : 8 + 644 * i / (latest.length - 1), y: y(run.score) })),
  }
}
