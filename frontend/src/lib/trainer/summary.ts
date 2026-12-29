import type { ScenarioRun, TrackedProgress } from './tracker'

/** The foreground target follows the first unfinished sensitivity in menu order.
 * Count individual plays, never extra runs or the number of sensitivity rows. */
export function scenarioSummary({ goals }: TrackedProgress) {
  return {
    current: goals.find(g => !g.complete) ?? goals[0],
    qualified: goals.reduce((sum, g) => sum + g.qualified, 0),
    required: goals.reduce((sum, g) => sum + g.goal.required, 0),
  }
}

/** Records arrive in two streams (disk and live). Sort a copy, and show the
 * latest twelve from left to right. Scale the plot to include the goal line. */
export function recentPlot(runs: readonly ScenarioRun[], target: number | null) {
  const latest = [...runs].sort((a, b) => a.ts - b.ts).slice(-12)
  const values = latest.map(run => run.score)
  if (target != null) values.push(target)
  const low = Math.min(...values)
  const high = Math.max(...values)
  const y = (value: number) => high === low ? 75 : 135 - 120 * ((value - low) / (high - low))
  return {
    targetY: target == null ? null : y(target),
    points: latest.map((run, i) => ({ run, x: latest.length === 1 ? 330 : 8 + 644 * i / (latest.length - 1), y: y(run.score) })),
  }
}
