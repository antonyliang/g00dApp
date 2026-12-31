import { useCallback, useMemo } from 'react'
import { normalizeScenarioKey } from "../lib/utils"
import {
  addGoal,
  addTracked,
  clearAchievements,
  clearGoalAchievement,
  clearScenarioProgress,
  latchAchievedGoals,
  recalibrateGoals,
  removeGoal,
  removeTracked,
  reorderTracked,
  restartCompletedGoals,
  seedMissingTargets,
  updateGoal,
  type TrackedScenario,
} from '../lib/trainer/tracker'
import { useUIState } from './useUIState'

// The Threshold Tracker list is shared across tabs: the Benchmarks context menu
// and the Scenarios "Track" button both write to it, and the Trainer tab reads
// it. A plain (non route-scoped) useUIState key gives every mounted consumer the
// same live value plus localStorage persistence across restarts.
const TRACKER_KEY = 'trainer:thresholdTracker'

// Epoch ms of the last "clear progress", persisted alongside the list so the
// cutoff survives a restart. `0` stands for "never cleared" because useUIState
// round-trips through JSON, where `null` and a missing key are indistinguishable
// from a stored null.
const CLEARED_AT_KEY = 'trainer:thresholdTracker:clearedAt'

export function useThresholdTracker() {
  const [tracked, setTracked] = useUIState<TrackedScenario[]>(TRACKER_KEY, [])
  const [, setMenu] = useUIState('trainer:activeMenu', '')
  const [selection, setSelection] = useUIState('trainer:activeScenario', '')
  const [clearedAtRaw, setClearedAt] = useUIState<number>(CLEARED_AT_KEY, 0)
  const clearedAt = clearedAtRaw > 0 ? clearedAtRaw : null

  // Each action applies a pure list update from lib/trainer/tracker.
  const updates = useMemo(() => {
    const bind = <A extends unknown[]>(update: (list: TrackedScenario[], ...args: A) => TrackedScenario[]) =>
      (...args: A) => setTracked(prev => update(prev, ...args))
    return {
      track: bind(addTracked),
      reorder: bind(reorderTracked),
      addGoalFor: bind(addGoal),
      removeGoalFor: bind(removeGoal),
      updateGoalFor: bind(updateGoal),
      seedTargets: bind(seedMissingTargets),
      recalibrate: bind(recalibrateGoals),
      latchAchieved: bind(latchAchievedGoals),
      resetAchievements: bind(restartCompletedGoals),
      resetScenarioProgress: bind(clearScenarioProgress),
      reopenGoal: bind(clearGoalAchievement),
    }
  }, [setTracked])

  const untrack = useCallback(
    (name: string) => {
      const remaining = removeTracked(tracked, name)
      setTracked(remaining)
      if (selection === name) setSelection(remaining[0]?.name ?? '')
      if (!remaining.length) setMenu('')
    },
    [tracked, selection, setTracked, setSelection, setMenu],
  )

  // A new menu can reuse scenario names and goal IDs. Remount their editable drafts on start.
  const [menuRevision, setMenuRevision] = useUIState('trainer:menuRevision', 0, { persist: false })
  const startMenu = useCallback((items: TrackedScenario[], title = '', selected = '', cutoff = 0) => {
    setMenu(title)
    setSelection(items.some(item => item.name === selected) ? selected : items[0]?.name ?? '')
    setMenuRevision(prev => prev + 1)
    setTracked(items)
    setClearedAt(cutoff)
  }, [setMenuRevision, setTracked, setClearedAt, setMenu, setSelection])

  const appendScenarios = useCallback((items: TrackedScenario[]) =>
    setTracked(prev => [...prev, ...items.filter(item => !prev.some(t => normalizeScenarioKey(t.name) === normalizeScenarioKey(item.name)))]),
  [setTracked])

  const clearAll = useCallback(() => {
    setMenu('')
    setSelection('')
    setTracked([])
  }, [setMenu, setSelection, setTracked])

  /**
   * Clears all progress and restarts counting plays from `now`.
   */
  const clearProgress = useCallback((now: number) => {
    setClearedAt(now)
    setTracked(prev => clearAchievements(prev))
  }, [setClearedAt, setTracked])

  /** Drops the global cutoff so earlier plays in the active session count again. */
  const resetClearedProgress = useCallback(() => setClearedAt(0), [setClearedAt])

  return {
    ...updates,
    tracked,
    selection,
    menuRevision,
    startMenu,
    appendScenarios,
    clearedAt,
    untrack,
    clearAll,
    clearProgress,
    resetClearedProgress,
  }
}
