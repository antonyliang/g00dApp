import type { Benchmark, BenchmarkProgress, ScenarioRecord } from '../../types/ipc'
import { getScenarioName, normalizeScenarioKey } from '../utils'
import { makeGoal, type TrackedScenario } from './tracker'

export type SensitivityRow = { plays: string; sensitivity: string }
type Requirement = { required: number; cm360: number | null }

export function parseRequirements(rows: readonly SensitivityRow[]): Requirement[] | null {
  const requirements = rows.map(row => ({
    required: Number(row.plays),
    cm360: row.sensitivity.trim() ? Number(row.sensitivity) : null,
  }))
  if (!requirements.length || requirements.some(({ required, cm360 }) =>
    !Number.isInteger(required) || required < 1 || required > 999 ||
    (cm360 !== null && (!Number.isFinite(cm360) || cm360 <= 0))
  )) return null
  return requirements
}

export function buildMenuEntries(names: readonly string[], requirements: readonly Requirement[], percent: number): TrackedScenario[] {
  return names.map(name => ({
    name,
    goals: requirements.map((row, i) => ({ ...makeGoal(`g${i + 1}`, row), seedRatio: percent / 100 })),
  }))
}

export type ScenarioSource = { id: string; label: string; names: string[] }

export function scenarioSources(
  recent: readonly ScenarioRecord[],
  benchmarks: readonly Benchmark[],
  progresses: Readonly<Record<number, BenchmarkProgress>>,
): ScenarioSource[] {
  const difficulties = benchmarks.flatMap(benchmark => benchmark.difficulties.flatMap(difficulty => {
    const progress = progresses[difficulty.kovaaksBenchmarkId]
    const names = (progress?.categories ?? []).flatMap(category =>
      (category.groups ?? []).flatMap(group => (group.scenarios ?? []).map(scenario => scenario.name)))
    const label = `${benchmark.benchmarkName} · ${difficulty.difficultyName}`
    return names.length ? [{ id: String(difficulty.kovaaksBenchmarkId), label, names }] : []
  }))
  return [{ id: 'recent', label: 'Recently played', names: recent.map(getScenarioName) }, ...difficulties]
}

// Keep the first spelling (recent stats first) and exclude entries already on the menu.
export function availableScenarios(names: readonly string[], tracked: readonly TrackedScenario[]): Map<string, string> {
  const existing = new Set(tracked.map(item => normalizeScenarioKey(item.name)))
  const choices = new Map<string, string>()
  for (const name of names) {
    const key = normalizeScenarioKey(name)
    if (key && !existing.has(key) && !choices.has(key)) choices.set(key, name.trim())
  }
  return choices
}
