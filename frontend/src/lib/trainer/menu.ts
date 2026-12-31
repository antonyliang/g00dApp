import { normalizeScenarioKey } from '../utils'
import { addTracked, type TrackedScenario } from './tracker'

// A saved menu describes the training plan. Resolve percentages against the
// latest PB on each start, keeping manually typed scores absolute.
export function menuPlan(items: readonly TrackedScenario[], defaultRatio: number): TrackedScenario[] {
  return items.map(({ name, goals }) => ({
    name,
    goals: goals.map(({ id, required, cm360, seedRatio, threshold, manualBaseline }) => ({
      id, required, cm360, manualBaseline,
      threshold: seedRatio == null ? threshold : null,
      seedRatio: threshold == null ? seedRatio ?? defaultRatio : seedRatio,
      achieved: null,
      countsFrom: null,
    })),
  }))
}

// The saved plan stays separate from the in-progress copy parked while another menu is active.
type WorkingMenu = { items: TrackedScenario[]; selection: string; cutoff: number }
export type Menu = { name: string; items: TrackedScenario[]; favorite: boolean; paused?: WorkingMenu }

// Match the Trainer's current defaults while retaining the first display name.
export function menuAdditions(existing: readonly TrackedScenario[], names: readonly string[], ratio: number): TrackedScenario[] {
  const seen = new Set(existing.map(item => normalizeScenarioKey(item.name)))
  const additions: TrackedScenario[] = []
  for (const name of names) {
    const key = normalizeScenarioKey(name)
    if (!key || seen.has(key)) continue
    seen.add(key)
    additions.push(...addTracked([], name, ratio))
  }
  return additions
}
