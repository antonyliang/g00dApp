import type { BenchmarkProgress, ProgressCategory, ProgressScenario } from '../../types/ipc'
import { normalizeScenarioKey } from '../utils'

/** A category's scenarios, in order. A group with none can arrive as null. */
export function scenariosInCategory(category: ProgressCategory): ProgressScenario[] {
  return (category.groups ?? []).flatMap(group => group.scenarios ?? [])
}

/** Every scenario of a benchmark, in order across its categories and groups. */
export function scenariosIn(progress: BenchmarkProgress | null | undefined): ProgressScenario[] {
  return (progress?.categories ?? []).flatMap(scenariosInCategory)
}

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
  const scenarios = scenariosIn(progress)
  const key = normalizeScenarioKey(scenarioName)
  return scenarios.find(s => s.name === scenarioName)
    ?? scenarios.find(s => normalizeScenarioKey(s.name) === key)
    ?? null
}
