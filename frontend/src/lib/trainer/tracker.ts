// Pure core for the Trainer tab's "Threshold Tracker".
//
// A tracked scenario carries one or more *goals*. A goal is "N plays at or above
// score X, played at cm/360 Y" — so a single scenario can hold e.g. "2 plays of
// 100 at 40 cm/360" and "3 plays of 110 at 42 cm/360" side by side.
//
// A goal's target is set once and then frozen — defaulted to DEFAULT_TARGET_RATIO
// of the scenario's high score when the goal is first seeded, or typed by the
// user. Beating your PB afterwards does not move the bar.
//
// Two rules decide what a play is worth:
//
//   - A play counts for *one* goal, the strictest it clears (`assignPlays`).
//     Without that, a lenient goal completes for free off plays aimed at a
//     harder one sitting next to it.
//   - Completing a goal freezes the plays that earned it for the active session.
//     Reopening restarts the goal's count, so earlier plays cannot complete it again.

import type { Session } from '../../types/domain'
import { computeTarget, type TargetMode } from '../benchmarks/target'
import { getDatePlayed } from '../utils'

/** A single recorded run of a scenario, reduced to what the tracker needs. */
export type ScenarioRun = {
  /** Measured challenge duration excluding pauses, when recorded. */
  seconds?: number
  score: number
  /** Epoch ms of when the run was played. */
  ts: number
  /** Effective sensitivity in cm per 360° turn, when the stat file recorded it. */
  cm360: number | null
}

/**
 * A play as remembered on a completed goal.
 *
 * Deliberately a copy rather than a pointer into the run history: the whole
 * point of a latch is to survive a history refetch during the session. It
 * holds the same fields a live play chip renders.
 */
export type AchievedPlay = {
  score: number
  ts: number
  cm360: number | null
  isPB: boolean
}

/** Proof a goal was completed within its counting window. */
export type GoalAchievement = {
  /** Epoch ms the completion was recognised. */
  at: number
  /** The plays that satisfied it, oldest first. Written once, never appended to. */
  plays: AchievedPlay[]
}

/** One target within a tracked scenario. */
export type TrackerGoal = {
  id: string
  /**
   * Target score. `null` only until a target has been established — a scenario
   * with no recorded run yet has no high score to default from. Once set, by
   * `DEFAULT_TARGET_RATIO` of the high score or by the user, it is frozen: a
   * later PB does not raise it (see `seedMissingTargets`).
   */
  threshold: number | null
  /**
   * Threshold ratio selected when the goal was created, used to seed `threshold`
   * once the scenario has a score. Absent when the creating view showed no
   * threshold (the Scenarios tab), so the Trainer's current one applies.
   */
  seedRatio?: number
  /** Original pair for typed targets. Reuse it to avoid cumulative rounding on recalibration. */
  manualBaseline?: { pb: number, score: number }
  /** How many qualifying plays the user wants within the counting window. */
  required: number
  /** Sensitivity the plays must be at; `null` means any sensitivity counts. */
  cm360: number | null
  /**
   * Proof the goal was completed, written once by `latchAchievedGoals`.
   *
   * Goals persisted before latching existed have no such field, so at runtime
   * this is `undefined` for them however it is typed. Every read must therefore
   * test `== null`, never `=== null` — which is what `achievementApplies` is
   * for. The receipt is never edited or cleared by editing the goal; whether it
   * still *counts* is derived.
   */
  achieved: GoalAchievement | null
  /**
   * Epoch ms the goal last restarted its count, written by
   * `clearGoalAchievement`: plays before it are not credited to this goal.
   * `null` means the goal counts every play in the window.
   *
   * Without it, reopening a goal is a no-op: the plays that completed it are
   * still inside the counting window, so they are credited straight back and the
   * goal re-completes on the next render. Like `achieved`, goals persisted before
   * this field existed lack it, so reads must test `== null`.
   */
  countsFrom: number | null
}

/**
 * The fields a goal edit may touch.
 *
 * Deliberately excludes `achieved`: the goal row commits on every keystroke, and
 * a patch that could name the receipt would let a stray backspace throw a
 * completion away. Reopening a goal goes through `clearGoalAchievement`.
 */
export type GoalPatch = Partial<Pick<TrackerGoal, 'threshold' | 'required' | 'cm360'>>

/** A scenario the user has added to the tracker, as persisted. */
export type TrackedScenario = {
  name: string
  goals: TrackerGoal[]
  /** Only plays from this instant count after a scenario reset. */
  countsFrom?: number
}

/** A play credited to a goal. */
export type TrackedPlay = {
  score: number
  ts: number
  cm360: number | null
  /** True when this run beat every run of the scenario that came before it. */
  isPB: boolean
  /**
   * True when this play arrived at a goal with no room left: every goal it
   * cleared was already full, so it is credited here as an extra rather than
   * dropped on the floor.
   */
  overflow: boolean
}

export type GoalProgress = {
  goal: TrackerGoal
  /** The goal's target, or `null` while it has none yet. */
  threshold: number | null
  /**
   * The plays credited to this goal, oldest first.
   *
   * Every one of them clears the goal's target at its sensitivity — a play
   * counts for exactly one goal, so an attempt that qualified nowhere shows up
   * only in `TrackedProgress.playCount`. A latched goal lists its saved plays
   * here for the rest of the counting window.
   */
  plays: TrackedPlay[]
  /** Plays credited toward the requirement. Never exceeds `goal.required`. */
  qualified: number
  /** Plays credited to this goal beyond its requirement. */
  overflowCount: number
  /** Credited plays that also set a new personal best, overflow included. */
  pbCount: number
  /**
   * When this goal's completion was latched, or `null` when it is not latched —
   * including when a stored receipt no longer describes the goal because its
   * target moved.
   */
  achievedAt: number | null
  complete: boolean
}

export type TrackedProgress = {
  name: string
  /** Best score across all recorded runs, including this session. */
  personalBest: number | null
  /**
   * Runs inside the counting window, at any sensitivity — the scenario's play
   * count for the session. Unlike a goal's `plays`, which holds only the
   * attempts credited to that one goal, nothing is filtered out here: this is
   * every attempt, including the ones that qualified nowhere. Clearing progress
   * moves the window and takes this back to 0.
   */
  playCount: number
  /**
   * Runs in the window that set a new personal best, whether or not they
   * cleared a goal. A goal's `pbCount` only ever sees the plays credited to it,
   * so this is the one place a session best with no goal to its name is counted.
   */
  pbCount: number
  goals: GoalProgress[]
  /** True when every goal is complete (and there is at least one). */
  complete: boolean
}

export const DEFAULT_REQUIRED_PLAYS = 2

/** Fraction of a scenario's high score used as a goal's target when none is set. */
export const DEFAULT_TARGET_RATIO = 0.95

/**
 * How close a run's cm/360 must be to a goal's to count. Stat files record
 * sensitivity as a float, so an exact match would almost never hit; ±0.25 cm
 * keeps neighbouring setups like 40 and 42 cleanly separated.
 */
export const CM360_TOLERANCE = 0.25

export function makeGoal(id: string, patch: Partial<Omit<TrackerGoal, 'id'>> = {}): TrackerGoal {
  return {
    id,
    threshold: patch.threshold ?? null,
    ...(patch.seedRatio != null && { seedRatio: patch.seedRatio }),
    ...(patch.manualBaseline && { manualBaseline: patch.manualBaseline }),
    required: patch.required ?? DEFAULT_REQUIRED_PLAYS,
    cm360: patch.cm360 ?? null,
    // Explicitly null, never left undefined: JSON.stringify drops undefined keys
    // outright, so a goal that round-tripped through storage without the field
    // would be indistinguishable from one persisted before latching existed.
    achieved: patch.achieved ?? null,
    countsFrom: patch.countsFrom ?? null,
  }
}

/** Next free goal id for a scenario. Pure, so goal creation stays testable. */
export function nextGoalId(goals: readonly TrackerGoal[]): string {
  const max = goals.reduce((m, g) => {
    const n = Number(/^g(\d+)$/.exec(g.id)?.[1] ?? NaN)
    return Number.isFinite(n) && n > m ? n : m
  }, 0)
  return `g${max + 1}`
}

/**
 * Adds a scenario (with one blank goal) if it isn't tracked yet. `seedRatio` is
 * the threshold selected where the user clicked Track; the goal keeps it so its
 * target is seeded at that ratio even if the first score arrives later.
 */
export function addTracked(
  list: readonly TrackedScenario[],
  name: string,
  seedRatio?: number,
): TrackedScenario[] {
  const trimmed = name.trim()
  if (!trimmed) return list as TrackedScenario[]
  if (list.some(t => t.name === trimmed)) return list as TrackedScenario[]
  const goal = makeGoal('g1')
  return [...list, { name: trimmed, goals: [seedRatio === undefined ? goal : { ...goal, seedRatio }] }]
}

export function removeTracked(list: readonly TrackedScenario[], name: string): TrackedScenario[] {
  return list.filter(t => t.name !== name)
}

export function isTracked(list: readonly TrackedScenario[], name: string): boolean {
  return list.some(t => t.name === name.trim())
}

/** Adds a fresh goal, capturing the selected ratio if the target cannot be seeded yet. */
export function addGoal(
  list: readonly TrackedScenario[],
  name: string,
  personalBest: number | null,
  ratio: number,
  mode: TargetMode,
): TrackedScenario[] {
  return mapScenario(list, name, scenario => {
    const threshold = defaultTargetFor(personalBest, ratio, mode)
    const goal = makeGoal(nextGoalId(scenario.goals), { threshold })
    return {
      ...scenario,
      goals: [...scenario.goals, { ...goal, seedRatio: ratio }],
    }
  })
}

/**
 * Moves the scenario at `from` to index `to`, shifting the rest along.
 *
 * Out-of-range indices and a no-op move return `list` itself, so callers can use
 * reference equality to skip a redundant write.
 */
export function reorderTracked(
  list: readonly TrackedScenario[],
  from: number,
  to: number,
): TrackedScenario[] {
  const last = list.length - 1
  if (from < 0 || from > last || to < 0 || to > last || from === to) {
    return list as TrackedScenario[]
  }
  const next = [...list]
  const [moved] = next.splice(from, 1)
  next.splice(to, 0, moved)
  return next
}

/** Removes a goal. The scenario keeps at least one goal. */
export function removeGoal(
  list: readonly TrackedScenario[],
  name: string,
  goalId: string,
): TrackedScenario[] {
  return mapScenario(list, name, t => {
    const goals = t.goals.filter(g => g.id !== goalId)
    return { ...t, goals: goals.length > 0 ? goals : [makeGoal(nextGoalId(t.goals))] }
  })
}

export function updateGoal(
  list: readonly TrackedScenario[],
  name: string,
  goalId: string,
  patch: GoalPatch,
): TrackedScenario[] {
  return mapScenario(list, name, t => ({
    ...t,
    goals: t.goals.map(g => {
      if (g.id !== goalId) return g
      if (patch.threshold === undefined) return { ...g, ...patch }
      return { ...g, ...patch, seedRatio: undefined, manualBaseline: undefined }
    }),
  }))
}

function mapScenario(
  list: readonly TrackedScenario[],
  name: string,
  fn: (t: TrackedScenario) => TrackedScenario,
): TrackedScenario[] {
  return list.map(t => (t.name === name ? fn(t) : t))
}

/**
 * Parses a user-typed score/sensitivity. Blank, non-numeric, or non-positive
 * input means "unset".
 */
export function parseNumericInput(raw: string): number | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  const n = Number(trimmed)
  return Number.isFinite(n) && n > 0 ? n : null
}

/** Parses a user-typed play requirement, clamped to a sane whole number. */
export function parseRequiredInput(raw: string, fallback = DEFAULT_REQUIRED_PLAYS): number {
  const trimmed = raw.trim()
  // Blank means "mid-edit", not "one play". Without this, `Number('')` is 0,
  // which is finite and clamps up to 1 — so backspacing the field would commit a
  // requirement the user never typed.
  if (!trimmed) return fallback
  const n = Number(trimmed)
  if (!Number.isFinite(n)) return fallback
  return Math.max(1, Math.min(999, Math.floor(n)))
}

/**
 * The target a fresh goal starts at: the scenario's `mode` formula applied to
 * its high score at the given threshold `ratio`, rounded to two decimals. `null`
 * when there is no high score to work from.
 */
export function defaultTargetFor(
  personalBest: number | null,
  ratio: number = DEFAULT_TARGET_RATIO,
  mode: TargetMode = 'raw',
): number | null {
  if (personalBest == null || !Number.isFinite(ratio) || ratio <= 0) return null
  return Math.round(computeTarget(mode, personalBest, ratio) * 100) / 100
}

/**
 * Fills in the target of every goal that has none, from `defaultTargetFor` of
 * the scenario's high score in `pbByName`.
 *
 * This is what makes a target stick: it is written into the goal once, so a PB
 * set afterwards leaves it alone. Goals for a scenario with no recorded run
 * (and so no entry in `pbByName`) stay unseeded until one lands.
 *
 * Returns `list` itself when there is nothing to seed, so callers can use
 * reference equality to skip a redundant write.
 */
export function seedMissingTargets(
  list: readonly TrackedScenario[],
  pbByName: ReadonlyMap<string, number | null>,
  ratio: number = DEFAULT_TARGET_RATIO,
  modeByName: ReadonlyMap<string, TargetMode> = new Map(),
): TrackedScenario[] {
  let changed = false
  const next = list.map(scenario => {
    const personalBest = pbByName.get(scenario.name) ?? null
    if (personalBest == null) return scenario
    const mode = modeByName.get(scenario.name) ?? 'raw'
    const goals = scenario.goals.map(goal => {
      if (goal.threshold != null) {
        // Includes legacy typed scores for which the original PB was never saved.
        if (goal.seedRatio != null || goal.manualBaseline || personalBest <= 0) return goal
        return { ...goal, manualBaseline: { pb: personalBest, score: goal.threshold } }
      }
      const threshold = defaultTargetFor(personalBest, goal.seedRatio ?? ratio, mode)
      return threshold == null ? goal : { ...goal, threshold, seedRatio: goal.seedRatio ?? ratio }
    })
    if (goals.every((goal, index) => goal === scenario.goals[index])) return scenario
    changed = true
    return { ...scenario, goals }
  })
  return changed ? next : (list as TrackedScenario[])
}

/** Explicit menu action. Keep per-goal ratios, sensitivity requirements and recorded plays. */
export function recalibrateGoals(
  list: TrackedScenario[],
  pbByName: ReadonlyMap<string, number | null>,
  modeByName: ReadonlyMap<string, TargetMode>,
): TrackedScenario[] {
  const next = list.map(scenario => {
    const pb = pbByName.get(scenario.name)
    const mode = modeByName.get(scenario.name)
    if (pb == null || pb <= 0 || !mode) return scenario
    const goals = scenario.goals.map(goal => {
      if (goal.threshold == null) return goal
      const base = goal.manualBaseline
      let threshold: number | null
      if (goal.seedRatio != null) {
        threshold = defaultTargetFor(pb, goal.seedRatio, mode)
      } else if (base) {
        // Raw scales points. Decay scales elapsed seconds (1000 minus score),
        // equivalent to inverting the decay formula then applying it to the new PB.
        const origin = mode === 'decay' ? 1000 : 0
        if (base.pb === origin) return goal
        const scaled = origin + (base.score - origin) * (pb - origin) / (base.pb - origin)
        threshold = pb === base.pb ? base.score : Math.round(scaled * 100) / 100
      } else return goal
      if (threshold == null || !Number.isFinite(threshold) || threshold === goal.threshold) return goal
      return { ...goal, threshold }
    })
    return goals.every((goal, i) => goal === scenario.goals[i]) ? scenario : { ...scenario, goals }
  })
  return next.every((scenario, i) => scenario === list[i]) ? list : next
}

export type ProgressWindow = { from: number, through: number }

/** Count completed runs in the active session, after any global reset. */
export function sessionProgressWindow(session: Session | null, clearedAt: number | null): ProgressWindow | null {
  const oldest = session?.items[session.items.length - 1]
  if (!session || !oldest) return null
  return {
    from: Math.max(Date.parse(getDatePlayed(oldest.stats)), clearedAt ?? -Infinity),
    through: Date.parse(session.end),
  }
}

/** Whether a run's sensitivity satisfies a goal's. A goal without a cm/360 takes any run. */
export function matchesSens(
  runCm360: number | null,
  goalCm360: number | null,
  tolerance = CM360_TOLERANCE,
): boolean {
  if (goalCm360 == null) return true
  if (runCm360 == null) return false
  return Math.abs(runCm360 - goalCm360) <= tolerance
}

// --- completion receipts ---

/**
 * Whether a goal's stored achievement still describes what the goal asks for.
 *
 * The receipt is never edited or cleared by editing the goal — it records plays
 * that actually happened. What changes is whether it still *counts*: raise the
 * target, demand a tighter sensitivity, or ask for more plays, and the banked
 * plays stop satisfying the goal, which reopens it. Lower the bar back and it
 * counts again.
 *
 * Deriving this rather than clearing on edit is what makes the goal row safe to
 * commit on every keystroke: typing "1" on the way to "110", or backspacing the
 * play count, cannot throw a completion away. Testing `== null` also tolerates
 * goals persisted before latching existed, whose field is missing rather than
 * null.
 */
export function achievementApplies(goal: TrackerGoal): boolean {
  const { achieved, threshold, cm360, required } = goal
  if (achieved == null || threshold == null) return false
  return (
    achieved.plays.length >= required &&
    achieved.plays.every(p => p.score >= threshold && matchesSens(p.cm360, cm360))
  )
}

/**
 * Latches every goal that `progressByName` reports complete but that has no
 * achievement standing, stamping it with `at` and the plays that satisfied it.
 *
 * A receipt freezes a completion for as long as its plays belong to the
 * counting window, even if scenario history is temporarily unavailable.
 *
 * `at` is a parameter because a pure function must not read the clock; the view
 * passes `Date.now()`, exactly as it already does for clearing progress.
 *
 * Returns `list` itself when there is nothing to latch, and untouched scenarios
 * by reference, so callers can use reference equality to skip a redundant write.
 */
export function latchAchievedGoals(
  list: readonly TrackedScenario[],
  progressByName: ReadonlyMap<string, TrackedProgress>,
  at: number,
): TrackedScenario[] {
  let changed = false
  const next = list.map(t => {
    const progress = progressByName.get(t.name)
    if (!progress) return t

    // Keyed by goal id rather than position: a keystroke may have added, removed
    // or reordered goals between the render that produced `progress` and this
    // call.
    const byId = new Map(progress.goals.map(gp => [gp.goal.id, gp]))
    let scenarioChanged = false
    const goals = t.goals.map(goal => {
      const gp = byId.get(goal.id)
      if (!gp?.complete || gp.achievedAt != null) return goal
      // Discard render snapshots when the goal was edited or restarted.
      if (!sameTarget(gp.goal, goal) || gp.goal.countsFrom !== goal.countsFrom || gp.goal.achieved !== goal.achieved) return goal
      const plays = gp.plays.filter(p => !p.overflow).map(toAchievedPlay)
      if (plays.some(play => play.ts < (t.countsFrom ?? -Infinity))) return goal
      scenarioChanged = true
      changed = true
      return { ...goal, achieved: { at, plays } }
    })
    return scenarioChanged ? { ...t, goals } : t
  })
  return changed ? next : (list as TrackedScenario[])
}

/** Whether two goals ask for the same thing, ignoring identity and receipts. */
function sameTarget(a: TrackerGoal, b: TrackerGoal): boolean {
  return a.threshold === b.threshold && a.required === b.required && a.cm360 === b.cm360
}

function toAchievedPlay(play: TrackedPlay): AchievedPlay {
  return { score: play.score, ts: play.ts, cm360: play.cm360, isPB: play.isPB }
}

/**
 * Reopens every completed goal, dropping the receipts but leaving targets, play
 * requirements and sensitivities untouched — this reopens goals, it does not
 * reconfigure them.
 *
 * Returns `list` itself when no goal carries a receipt.
 */
export function clearAchievements(list: readonly TrackedScenario[]): TrackedScenario[] {
  let changed = false
  const next = list.map(t => {
    if (!t.goals.some(g => g.achieved != null)) return t
    changed = true
    return { ...t, goals: t.goals.map(g => (g.achieved != null ? { ...g, achieved: null } : g)) }
  })
  return changed ? next : (list as TrackedScenario[])
}

/**
 * Reopens every completed goal and restarts its count at `at`, the way
 * `clearGoalAchievement` does for one. This is the "Reset completed goals"
 * button: without the restart, the plays that completed each goal are still
 * inside the counting window and complete it again straight away.
 *
 * "Completed" means a receipt that still applies — what the view shows as done.
 * A goal whose receipt has stopped describing it is already counting live plays,
 * so restarting it would throw away progress the user never saw as complete.
 *
 * Unlike `clearAchievements`, which "Clear progress" uses alongside moving the
 * whole window, this leaves the window alone, so its restart is per goal.
 *
 * Returns `list` itself, and untouched scenarios by reference, when no goal is
 * complete.
 */
export function restartCompletedGoals(
  list: readonly TrackedScenario[],
  at: number,
  window: ProgressWindow | null,
): TrackedScenario[] {
  let changed = false
  const next = list.map(scenario => {
    const scopedWindow = windowForScenario(scenario, window)
    const goals = scenario.goals.map(goal => achievementApplies(goalInWindow(goal, scopedWindow))
      ? { ...goal, achieved: null, countsFrom: at }
      : goal)
    if (goals.every((goal, index) => goal === scenario.goals[index])) return scenario
    changed = true
    return { ...scenario, goals }
  })
  return changed ? next : (list as TrackedScenario[])
}

/** Clears one scenario's receipts and starts counting its plays from the reset. */
export function clearScenarioProgress(
  list: readonly TrackedScenario[],
  name: string,
  at: number,
): TrackedScenario[] {
  return mapScenario(list, name, scenario => ({
    ...scenario,
    // A play recorded at the reset instant was already present.
    countsFrom: at + 1,
    goals: scenario.goals.map(goal => goal.achieved == null ? goal : { ...goal, achieved: null }),
  }))
}

/**
 * Reopens one goal and restarts its count at `at`, so only plays from then on
 * are credited to it. Dropping the receipt alone would not reopen anything: the
 * plays that earned it are still inside the counting window and would complete
 * the goal again straight away.
 *
 * Plays before `at` are only off-limits to *this* goal; one that also clears a
 * looser goal can still be credited there, under the usual strictest-first rule.
 *
 * Returns `list` itself when that goal carries no receipt, or does not exist, so
 * callers can skip a redundant write.
 */
export function clearGoalAchievement(
  list: readonly TrackedScenario[],
  name: string,
  goalId: string,
  at: number,
): TrackedScenario[] {
  let changed = false
  const next = list.map(t => {
    if (t.name !== name || !t.goals.some(g => g.id === goalId && g.achieved != null)) return t
    changed = true
    return {
      ...t,
      goals: t.goals.map(g => (g.id === goalId ? { ...g, achieved: null, countsFrom: at } : g)),
    }
  })
  return changed ? next : (list as TrackedScenario[])
}

// --- crediting plays to goals ---

/**
 * Goal indices ordered strictest first: a goal with a cm/360 outranks an "any
 * sensitivity" goal, then the higher target wins, then the goal's position in
 * the scenario's list.
 *
 * List position is the final key rather than a value the user edits, which makes
 * the order *total* — so it does not lean on `Array.prototype.sort` being
 * stable — and stable under editing: retyping a play requirement or nudging a
 * target cannot silently reshuffle which goal a play lands in.
 *
 * `required` is deliberately not a key: it says how much work the goal wants,
 * not how hard one play has to be, so two goals differing only there are equally
 * strict for a single play. Neither is cm/360 *distance*: two goals within
 * 2 × CM360_TOLERANCE of each other (40.0 and 40.4, say) really can both take
 * one run, and ranking by nearness would make assignment jitter on a float the
 * user is halfway through typing. Target then list order settles it instead.
 *
 * A goal with no target yet sorts last; it clears nothing anyway.
 */
export function rankGoalsByStrictness(goals: readonly TrackerGoal[]): number[] {
  return goals
    .map((_, i) => i)
    .sort((a, b) => {
      const ga = goals[a]
      const gb = goals[b]
      const anyA = ga.cm360 == null ? 1 : 0
      const anyB = gb.cm360 == null ? 1 : 0
      if (anyA !== anyB) return anyA - anyB
      const ta = ga.threshold ?? -Infinity
      const tb = gb.threshold ?? -Infinity
      if (ta !== tb) return tb - ta
      return a - b
    })
}

/**
 * Whether a play qualifies for a goal at all: clears its target, at its
 * sensitivity, and was played since the goal last restarted its count.
 */
export function matchesGoal(run: ScenarioRun, goal: TrackerGoal): boolean {
  return (
    goal.threshold != null &&
    run.score >= goal.threshold &&
    matchesSens(run.cm360, goal.cm360) &&
    (goal.countsFrom == null || run.ts >= goal.countsFrom)
  )
}

/**
 * How many more plays a goal has room for. A latched goal has none, which is
 * what lets live plays fall through to looser goals instead of piling onto one
 * that is already done.
 */
function goalCapacity(goal: TrackerGoal): number {
  return achievementApplies(goal) ? 0 : Math.max(0, goal.required)
}

/** Where a counted play landed. */
export type PlayAssignment = {
  /** Index into the scenario's goals. */
  goalIndex: number
  /** True when every goal this play cleared was already full. */
  overflow: boolean
}

/**
 * Assigns each play to exactly one goal: the strictest goal it clears that still
 * has room, or — when every goal it clears is full — the strictest goal it
 * clears at all, so the play still shows up as an extra rather than vanishing.
 * `null` for a play that clears no goal.
 *
 * The result lines up index-for-index with `plays`, which must be chronological:
 * this is one greedy pass, so an earlier play claims capacity ahead of a later
 * one. That makes assignment append-only — recomputing after a new play
 * reproduces every earlier assignment identically, which matters because this
 * core is recomputed from scratch on every render — at the cost of not being a
 * maximum matching.
 *
 * The trade is deliberate. Given `G = 100 @ 40 cm/360` and `H = 110 @ any`, both
 * wanting one play, the runs `115 @ 40` then `105 @ 40` both land on G and leave
 * H empty, where sending the 115 to H would have completed both. No fixed
 * priority rule avoids that — swapping the two ranking keys fixes this case and
 * breaks its mirror — so the choice is greedy or a real matching algorithm.
 * Greedy wins here because a user can predict where a play lands from a two-line
 * rule and an already-rendered chip never moves; the failure mode delays a
 * completion rather than miscounting it, and the wasted play is on screen as an
 * overflow chip.
 */
export function assignPlays(
  goals: readonly TrackerGoal[],
  plays: readonly ScenarioRun[],
): Array<PlayAssignment | null> {
  const order = rankGoalsByStrictness(goals)
  // Capacity is consumed across iterations, so this stays an imperative loop.
  const remaining = goals.map(goalCapacity)
  const assignments: Array<PlayAssignment | null> = []

  for (const play of plays) {
    const matches = order.filter(i => matchesGoal(play, goals[i]))
    if (matches.length === 0) {
      assignments.push(null)
      continue
    }
    const roomy = matches.find(i => remaining[i] > 0)
    if (roomy == null) {
      assignments.push({ goalIndex: matches[0], overflow: true })
      continue
    }
    remaining[roomy] -= 1
    assignments.push({ goalIndex: roomy, overflow: false })
  }

  return assignments
}

function windowForScenario(scenario: TrackedScenario, window: ProgressWindow | null): ProgressWindow | null {
  return window && { ...window, from: Math.max(window.from, scenario.countsFrom ?? -Infinity) }
}

function goalInWindow(goal: TrackerGoal, window: ProgressWindow | null): TrackerGoal {
  if (goal.achieved == null) return goal
  const from = Math.max(window?.from ?? Infinity, goal.countsFrom ?? -Infinity)
  return window && goal.achieved.plays.every(play => play.ts >= from && play.ts <= window.through)
    ? goal
    : { ...goal, achieved: null }
}

/** Derives session progress while using full history to identify personal bests. */
export function computeTrackedProgress(
  tracked: TrackedScenario,
  runs: readonly ScenarioRun[],
  window: ProgressWindow | null,
): TrackedProgress {
  const scopedWindow = windowForScenario(tracked, window)
  const scopedGoals = tracked.goals.map(goal => goalInWindow(goal, scopedWindow))
  const ordered = [...runs]
    .filter(r => Number.isFinite(r.score) && Number.isFinite(r.ts))
    .sort((a, b) => a.ts - b.ts)

  const personalBest = maxScore(ordered)

  // Walk the full history so "is this a PB?" is judged against every earlier
  // run, then keep only the ones inside the counting window. PB is
  // scenario-wide: a new high score is one whatever sensitivity produced it.
  let best = -Infinity
  const countedRuns: Array<ScenarioRun & { isPB: boolean }> = []
  for (const run of ordered) {
    const isPB = run.score > best
    if (isPB) best = run.score
    if (scopedWindow && run.ts >= scopedWindow.from && run.ts <= scopedWindow.through) {
      countedRuns.push({ ...run, isPB })
    }
  }

  // Keep banked plays out of the live assignment pass to avoid double credit.
  const bankedKeys = new Set(
    scopedGoals.flatMap(g => (achievementApplies(g) ? (g.achieved?.plays ?? []).map(playKey) : [])),
  )
  const assignable = bankedKeys.size === 0
    ? countedRuns
    : countedRuns.filter(r => !bankedKeys.has(playKey(r)))

  const assignments = assignPlays(scopedGoals, assignable)
  const assigned = scopedGoals.map<TrackedPlay[]>(() => [])
  assignments.forEach((a, i) => {
    if (a == null) return
    const run = assignable[i]
    assigned[a.goalIndex].push({
      score: run.score,
      ts: run.ts,
      cm360: run.cm360,
      isPB: run.isPB,
      overflow: a.overflow,
    })
  })

  const goals = scopedGoals.map<GoalProgress>((goal, i) => {
    const latched = achievementApplies(goal)
    const plays = goalPlays(goal, assigned[i], latched)
    // A latched goal's receipt holds at least `required` plays by definition, so
    // this is an exact count of remembered qualifying plays, not a fiction.
    const qualified = latched ? goal.required : plays.filter(p => !p.overflow).length
    return {
      goal: tracked.goals[i],
      threshold: goal.threshold,
      plays,
      qualified,
      overflowCount: plays.filter(p => p.overflow).length,
      pbCount: plays.filter(p => p.isPB).length,
      achievedAt: latched ? (goal.achieved?.at ?? null) : null,
      complete: latched || (goal.required > 0 && qualified >= goal.required),
    }
  })

  return {
    name: tracked.name,
    personalBest,
    playCount: countedRuns.length,
    pbCount: countedRuns.filter(r => r.isPB).length,
    goals,
    complete: goals.length > 0 && goals.every(g => g.complete),
  }
}

/**
 * The plays a goal shows: its live assignments, or — once latched — its receipt.
 *
 * The receipt is the authority on credit for a latched goal, because in the
 * session it completed, its qualifying runs are *both* banked in the receipt and
 * still inside the counting window. Concatenating the two would double every
 * chip, so live plays already named in the receipt are dropped on the same
 * `ts|score` key the run history is deduped on.
 */
function goalPlays(
  goal: TrackerGoal,
  assigned: readonly TrackedPlay[],
  latched: boolean,
): TrackedPlay[] {
  const banked = goal.achieved?.plays
  if (!latched || banked == null) return [...assigned]

  const bankedKeys = new Set(banked.map(playKey))
  return [
    ...banked.slice(0, goal.required).map(p => ({ ...p, overflow: false })),
    // Only reachable when the requirement was lowered after the goal was latched.
    ...banked.slice(goal.required).map(p => ({ ...p, overflow: true })),
    ...assigned.filter(p => !bankedKeys.has(playKey(p))).map(p => ({ ...p, overflow: true })),
  ].sort((a, b) => a.ts - b.ts)
}

function playKey(play: { ts: number, score: number }): string {
  return `${play.ts}|${play.score}`
}

function maxScore(runs: readonly ScenarioRun[]): number | null {
  if (runs.length === 0) return null
  return runs.reduce((m, r) => (r.score > m ? r.score : m), -Infinity)
}
