import type { BenchmarkProgress, ProgressScenario } from '../../types/ipc'
import { normalizeScenarioKey } from '../utils'

/**
 * Locate a scenario's progress (score, rank, thresholds) within a benchmark
 * progress payload by name. An exact match wins; otherwise local names that
 * differ from the benchmark's by casing or a decorative prefix match too.
 */
export function findScenarioInProgress(
  progress: BenchmarkProgress | null | undefined,
  scenarioName: string,
): ProgressScenario | null {
  if (!progress || !scenarioName) return null
  const scenarios = (progress.categories || []).flatMap(cat => (cat.groups || []).flatMap(g => g.scenarios || []))
  const key = normalizeScenarioKey(scenarioName)
  return scenarios.find(s => s.name === scenarioName)
    ?? scenarios.find(s => normalizeScenarioKey(s.name) === key)
    ?? null
}

/**
 * Overall "complete" rank for a benchmark: the weakest (lowest) rank achieved
 * across every scenario. KovaaK's overall rank is a *complete* rank — you only
 * hold a rank overall once every scenario meets it — so it equals the minimum
 * scenarioRank across all categories, not the rank reached in the strongest
 * categories. (e.g. Cerulean in 3 categories + Viridian in 1 => Viridian.)
 *
 * Returns the 1-indexed rank, 0 when at least one scenario is still below the
 * first rank, or -1 when the benchmark has no scenarios at all.
 */
export function computeOverallCompleteRank(progress: BenchmarkProgress | null | undefined): number {
  if (!progress) return -1
  let min = Infinity
  for (const cat of (progress.categories || [])) {
    for (const g of (cat.groups || [])) {
      for (const s of (g.scenarios || [])) {
        const r = Number(s?.scenarioRank ?? 0)
        if (r < min) min = r
      }
    }
  }
  if (min === Infinity) return -1
  return min < 0 ? 0 : min
}
