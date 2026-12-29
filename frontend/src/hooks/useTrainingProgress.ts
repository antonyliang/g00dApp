import { createContext, useContext, useMemo } from 'react'
import { useTrackedRuns } from '../components/trainer/useTrackedRuns'
import { computeTrackedProgress, type ProgressWindow, type TrackedScenario } from '../lib/trainer/tracker'

const empty: TrackedScenario[] = []
export const TrainingProgressContext = createContext<ReturnType<typeof useLiveProgress> | null>(null)

function useLiveProgress(tracked: TrackedScenario[], window: ProgressWindow | null) {
  const names = useMemo(() => tracked.map(t => t.name), [tracked])
  const runsByName = useTrackedRuns(names)
  return useMemo(() => ({
    runsByName,
    progresses: tracked.map(t => computeTrackedProgress(t, runsByName.get(t.name) ?? [], window)),
  }), [tracked, runsByName, window])
}

// The shell owns the live subscriptions across route changes. A standalone
// Trainer (without the shell) can still manage its own history.
export function useTrainingProgress(tracked: TrackedScenario[], window: ProgressWindow | null) {
  const shared = useContext(TrainingProgressContext)
  const local = useLiveProgress(shared ? empty : tracked, window)
  return shared ?? local
}
