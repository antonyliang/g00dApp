import type { TrackedScenario, ProgressWindow } from './tracker'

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

export function dayWindow(now: Date, clearedAt: number | null): ProgressWindow {
  const year = now.getFullYear()
  const month = now.getMonth()
  const day = now.getDate()
  return {
    from: Math.max(new Date(year, month, day).getTime(), clearedAt ?? -Infinity),
    through: new Date(year, month, day + 1).getTime() - 1,
  }
}
