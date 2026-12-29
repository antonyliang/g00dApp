// Helpers for computing which rank columns to auto-hide

import type { BenchmarkProgress } from '../../types/ipc'

/**
 * Compute which rank indices should be hidden automatically.
 * Strategy: hide earliest (left-most) fully-cleared ranks while keeping at least `targetVisible` columns visible.
 * - "Cleared" means every scenario's achieved rank is strictly greater than the rank index.
 * - We hide at most `totalRanks - targetVisible` columns from the left.
 */
export function autoHiddenRanks(
  totalRanks: number,
  scenarioRanks: number[],
  enabled: boolean,
  targetVisible: number,
): Set<number> {
  const hidden = new Set<number>()
  if (!enabled) return hidden
  const n = Math.max(0, Math.floor(totalRanks || 0))
  if (n === 0) return hidden
  const ranksArr = Array.isArray(scenarioRanks) ? scenarioRanks : []
  if (ranksArr.length === 0) return hidden

  const target = Math.max(1, Math.min(n, Math.floor(targetVisible || 1)))

  // The earliest fully-cleared span on the left is min achieved across all scenarios
  let minAchieved = Number.POSITIVE_INFINITY
  for (const sr of ranksArr) {
    const r = Math.max(0, Math.min(n, Number(sr || 0)))
    if (r < minAchieved) minAchieved = r
  }
  if (!Number.isFinite(minAchieved) || minAchieved <= 0) return hidden

  // We can hide at most this many while keeping target columns visible
  const maxHide = Math.max(0, n - target)
  const hideCount = Math.max(0, Math.min(maxHide, Math.floor(minAchieved)))
  for (let i = 0; i < hideCount; i++) hidden.add(i)
  return hidden
}

/** The user's rank-column preferences, as stored for one benchmark (or page-wide). */
export type RankVisibilitySettings = {
  autoHideCleared: boolean
  visibleRankCount: number
  manuallyHidden: ReadonlySet<number>
}

/**
 * Which rank columns a benchmark shows, given the user's preferences and how far
 * its scenarios have got.
 *
 * Pure, and deliberately per-benchmark: both the rank count and the achieved
 * ranks that drive auto-hiding come from one benchmark's progress, so a page
 * showing several has to resolve this once per benchmark rather than hoisting it.
 */
export function resolveVisibleRankIndices(
  totalRanks: number,
  scenarioRanks: readonly number[],
  settings: RankVisibilitySettings,
): number[] {
  const n = Math.max(0, Math.floor(totalRanks || 0))
  const autoHidden = autoHiddenRanks(
    n,
    [...scenarioRanks],
    settings.autoHideCleared,
    settings.visibleRankCount,
  )
  const visible = Array.from({ length: n }, (_, i) => i)
    .filter(i => !settings.manuallyHidden.has(i) && !autoHidden.has(i))
  // Hiding every rank would leave a table with nothing to measure against, so the
  // last one always survives.
  return visible.length === 0 && n > 0 ? [n - 1] : visible
}

/** Every scenario's achieved rank in a benchmark, flattened across categories and groups. */
export function scenarioRanksIn(progress: BenchmarkProgress | null | undefined): number[] {
  return (progress?.categories ?? []).flatMap(cat =>
    (cat.groups ?? []).flatMap(g => (g.scenarios ?? []).map(s => Number(s.scenarioRank || 0))),
  )
}
