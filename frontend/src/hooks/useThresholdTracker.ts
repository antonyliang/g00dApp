import { useCallback } from 'react'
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
  type GoalPatch,
  type ProgressWindow,
  type TrackedProgress,
  type TrackedScenario,
} from '../lib/trainer/tracker'
import type { TargetMode } from '../lib/benchmarks/target'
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

  const track = useCallback(
    (name: string, seedRatio?: number) => setTracked(prev => addTracked(prev, name, seedRatio)),
    [setTracked],
  )

  const untrack = useCallback(
    (name: string) => {
      const remaining = removeTracked(tracked, name)
      setTracked(remaining)
      if (selection === name) setSelection(remaining[0]?.name ?? '')
      if (!remaining.length) setMenu('')
    },
    [tracked, selection, setTracked, setSelection, setMenu],
  )

  /** Moves the scenario at `from` to index `to`. The order is persisted. */
  const reorder = useCallback(
    (from: number, to: number) => setTracked(prev => reorderTracked(prev, from, to)),
    [setTracked],
  )

  const addGoalFor = useCallback(
    (name: string, personalBest: number | null, ratio: number, mode: TargetMode) =>
      setTracked(prev => addGoal(prev, name, personalBest, ratio, mode)),
    [setTracked],
  )

  const recalibrate = useCallback(
    (pbs: ReadonlyMap<string, number | null>, modes: ReadonlyMap<string, TargetMode>) =>
      setTracked(prev => recalibrateGoals(prev, pbs, modes)),
    [setTracked],
  )

  const removeGoalFor = useCallback(
    (name: string, goalId: string) => setTracked(prev => removeGoal(prev, name, goalId)),
    [setTracked],
  )

  // GoalPatch, not the whole goal: this fires on every keystroke in the goal
  // row, and a patch that could name `achieved` would let a stray backspace
  // destroy a completion.
  const updateGoalFor = useCallback(
    (name: string, goalId: string, patch: GoalPatch) =>
      setTracked(prev => updateGoal(prev, name, goalId, patch)),
    [setTracked],
  )

  /**
   * Writes a default target into any goal that still lacks one, from `ratio` of
   * the high score in `pbByName`. `ratio` is the threshold the user has selected
   * (e.g. 0.95), used for goals without a saved selection. `modeByName` picks each scenario's target
   * formula (raw/decay), defaulting to raw. Idempotent: a goal is seeded at most
   * once, so the target stops tracking the PB the moment it lands.
   */
  const seedTargets = useCallback(
    (
      pbByName: ReadonlyMap<string, number | null>,
      ratio?: number,
      modeByName?: ReadonlyMap<string, TargetMode>,
    ) => setTracked(prev => seedMissingTargets(prev, pbByName, ratio, modeByName)),
    [setTracked],
  )

  /**
   * Freezes every goal `progressByName` reports complete, stamping it with `at`.
   *
   * Idempotent — a goal whose receipt still stands is left alone and the list
   * comes back by reference, avoiding persistence and subscriber work.
   */
  const latchAchieved = useCallback(
    (progressByName: ReadonlyMap<string, TrackedProgress>, at: number) =>
      setTracked(prev => latchAchievedGoals(prev, progressByName, at)),
    [setTracked],
  )

  /**
   * Reopens every completed goal, counting only plays from `at` (the view passes
   * `Date.now()`). Targets, requirements and scenarios are untouched.
   */
  const resetAchievements = useCallback(
    (at: number, window: ProgressWindow | null) => setTracked(prev => restartCompletedGoals(prev, at, window)),
    [setTracked],
  )

  const resetScenarioProgress = useCallback(
    (name: string, at: number) => setTracked(prev => clearScenarioProgress(prev, name, at)),
    [setTracked],
  )

  /** Reopens one goal, counting only plays from `at` (the view passes `Date.now()`). */
  const reopenGoal = useCallback(
    (name: string, goalId: string, at: number) =>
      setTracked(prev => clearGoalAchievement(prev, name, goalId, at)),
    [setTracked],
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
    tracked,
    selection,
    menuRevision,
    startMenu,
    appendScenarios,
    clearedAt,
    track,
    untrack,
    reorder,
    addGoalFor,
    removeGoalFor,
    updateGoalFor,
    seedTargets,
    recalibrate,
    latchAchieved,
    resetAchievements,
    resetScenarioProgress,
    reopenGoal,
    clearAll,
    clearProgress,
    resetClearedProgress,
  }
}
