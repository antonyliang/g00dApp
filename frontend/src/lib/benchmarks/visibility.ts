// Helpers for computing which rank columns to auto-hide

import type { BenchmarkProgress } from '../../types/ipc'
import { scenariosIn } from './progress'

/**
 * The leading rank columns every scenario has already passed. At least
 * `targetVisible` columns stay visible.
 */
export function autoHiddenRanks(
  totalRanks: number,
  scenarioRanks: readonly number[],
  enabled: boolean,
  targetVisible: number,
): Set<number> {
  if (!enabled || !scenarioRanks.length) return new Set()
  const count = Math.max(0, Math.min(totalRanks - Math.max(1, targetVisible), ...scenarioRanks))
  return new Set(Array.from({ length: count }, (_, i) => i))
}

/** The rank columns to show. The last always survives, so the table keeps something to measure against. */
export function visibleRanks(
  totalRanks: number,
  autoHidden: ReadonlySet<number>,
  manuallyHidden: ReadonlySet<number>,
): number[] {
  const visible = Array.from({ length: totalRanks }, (_, i) => i)
    .filter(i => !manuallyHidden.has(i) && !autoHidden.has(i))
  return visible.length || !totalRanks ? visible : [totalRanks - 1]
}

/** Every scenario's achieved rank in a benchmark, flattened across categories and groups. */
export function scenarioRanksIn(progress: BenchmarkProgress | null | undefined): number[] {
  return scenariosIn(progress).map(s => Number(s.scenarioRank || 0))
}
