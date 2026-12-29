import type { ScenarioRecord } from '../types/ipc'
import { getScenarioName, normalizeScenarioKey } from './utils'

// Links from Stats, Benchmarks and Trainer can name a scenario that has no
// loaded runs, or spell it as the benchmark does ("ADAD Trance") rather than as
// the local files do ("✦ ADAD Trance"). These helpers keep such a request
// pointing at the scenario the user asked for.

/** The entry of `names` meaning the same scenario as `wanted`, preferring an exact match. */
export function findScenarioName(names: readonly string[], wanted: string): string | undefined {
  if (names.includes(wanted)) return wanted
  const key = normalizeScenarioKey(wanted)
  return key ? names.find(name => normalizeScenarioKey(name) === key) : undefined
}

/**
 * The scenario to show for a stored selection. A selection with no loaded runs
 * is kept as is; only an empty one falls back to the first name.
 */
export function resolveSelectedScenario(names: readonly string[], selected: string): string {
  return selected ? findScenarioName(names, selected) ?? selected : names[0] ?? ''
}

/** Picker options that always include the selected scenario. */
export function withSelectedScenario(names: readonly string[], selected: string): readonly string[] {
  return !selected || names.includes(selected) ? names : [selected, ...names]
}

/**
 * Relabels records saved under another spelling of `name`, so code that groups
 * or filters a scenario's history by its exact name finds all of them.
 */
export function recordsUnderName(records: readonly ScenarioRecord[], name: string): ScenarioRecord[] {
  const key = normalizeScenarioKey(name)
  return records.map(record => {
    const recorded = getScenarioName(record)
    return recorded === name || normalizeScenarioKey(recorded) !== key
      ? record
      : { ...record, stats: { ...record.stats, Scenario: name } }
  })
}
