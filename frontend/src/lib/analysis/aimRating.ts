import { detectScoring } from '../trainer/scoring'
import { normalizeScenarioKey } from '../utils'
import { confidenceRetention, HALF_LIFE, returnChange, updateForm, type FormState, type RatingForm, type ReturnLoss } from './ratingForm'
import { dateOfDayNumber, dayNumber } from './training'
import { DEFAULT_MODIFIERS, resolvedFamilyKey, type FamilyOverrides } from './scenarioModifiers'

export const RATING_START_FAMILIES = 10
export const RATING_WINDOW = 40
export const PROVISIONAL_START_FAMILIES = 3

type Criteria = { families: number; practice: number; adjustment: number; samples: number }
const CALIBRATED: Criteria = { families: RATING_START_FAMILIES, practice: 40, adjustment: 24, samples: RATING_WINDOW }
const PROVISIONAL: Criteria = { families: PROVISIONAL_START_FAMILIES, practice: 5, adjustment: 3, samples: 8 }

const DAILY_CAP = 8
const TRIM_FRACTION = 0.05
export { RATING_GRACE_DAYS } from './ratingForm'
const RECOVERY_RUNS = 10
const DAY_MS = 86_400_000

/** Local filename time, YYYY-MM-DD HH:MM:SS. No sensitivity adjustment. */
export type RatingRun = { name: string; date: string; score: number; seconds?: number }
export type RatingChange = {
  name: string
  family: string
  /** Log performance weighted within this family, before its share of the overall rating. */
  familyPoints: number
  points: number
  mode: 'raw' | 'decay'
  /** Scores for raw scenarios, seconds for gauntlets (lower is better). */
  before: number
  after: number
}
export type RatingDay = { date: string; rating: number; changes: RatingChange[] }
export type RatingHistory = {
  form?: RatingForm
  days: RatingDay[]
  /** Includes the closing change into calibration day, anchored at 1,000. */
  provisional: RatingDay[]
  provisionalQualified: number
  /** Distinct families with at least one established baseline. */
  qualified: number
  progress: {
    name: string
    family: string
    qualified: boolean
    /** Established variant confidence and total plays to restore it. */
    recovery: { confidence: number; runs: number; idleDays: number } | null
    familiarization: number
    familiarizationTarget: number
    samples: number
  }[]
}

type Sample = { day: number; score: number; weight: number; retention?: number }
type Scenario = {
  name: string
  family: string
  attempts: number
  familiarization: number
  gauntletVotes: number
  effectiveRuns: number
  samples: Sample[]
}
type Estimate = {
  loss?: ReturnLoss
  day: number
  value: number
  mode: RatingChange['mode']
  confidence: number
  family: string
}

function familiarizationTarget(scenario: Scenario, familyPlays: number, criteria: Criteria): number {
  // A family can shorten the remaining adjustment, never reclaim past warmup runs.
  return familyPlays >= criteria.practice ? Math.max(scenario.familiarization, criteria.adjustment) : criteria.practice
}

function sampleDay(previous: Scenario, runs: RatingRun[], day: number, familyPlays: number, criteria: Criteria): Scenario {
  // Determine scoring independently from the first 40 attempts on this exact
  // variant, even if scoring evidence overlaps the start of its baseline.
  const evidence = runs.slice(0, Math.max(0, RATING_WINDOW - previous.attempts))
  const votes = evidence.filter(({ score, seconds }) =>
    detectScoring([{ score, seconds, ts: 0, cm360: null }]) === 'decay',
  ).length

  const remaining = familiarizationTarget(previous, familyPlays, criteria) - previous.familiarization
  const eligible = runs.slice(remaining)
  const added = Math.min(eligible.length, DAILY_CAP)
  const effectiveRuns = Math.min(RATING_WINDOW, previous.effectiveRuns + added)
  // Evict by weight, splitting the oldest run if the boundary falls inside it.
  let excess = previous.effectiveRuns + added - effectiveRuns
  let first = 0
  while (first < previous.samples.length && previous.samples[first].weight <= excess + 1e-9) {
    excess -= previous.samples[first++].weight
  }
  // Keep the effective counts for qualification and trimming, but give
  // pre-break scores an additional discount once per gap in rated practice.
  const last = previous.samples.at(-1)
  const idle = last ? day - last.day - 1 : 0
  const remainingSamples = previous.samples.slice(first)
  const retention = confidenceRetention(idle)
  const samples = criteria === CALIBRATED && previous.effectiveRuns === RATING_WINDOW && retention < 1
    ? remainingSamples.map(sample => ({ ...sample, retention: (sample.retention ?? 1) * retention }))
    : remainingSamples
  if (excess > 1e-9) samples[0] = { ...samples[0], weight: samples[0].weight - excess }
  for (const { score } of eligible) samples.push({ day, score, weight: added / eligible.length })
  return {
    ...previous,
    attempts: previous.attempts + runs.length,
    familiarization: previous.familiarization + Math.min(remaining, runs.length),
    gauntletVotes: previous.gauntletVotes + votes,
    effectiveRuns,
    samples,
  }
}

function trimmedScore({ samples, effectiveRuns }: Scenario, day: number): number {
  const trim = effectiveRuns * TRIM_FRACTION
  const sorted = [...samples].sort((a, b) => a.score - b.score)
  let center = 0
  let total = 0
  let weights = 0
  let position = 0
  // Intersect each run with the middle 90% by effective weight before aging it.
  for (const sample of sorted) {
    const start = position
    position += sample.weight
    const kept = Math.min(position, effectiveRuns - trim) - Math.max(start, trim)
    if (kept <= 1e-9) continue
    if (weights === 0) center = sample.score
    const weight = kept * (sample.retention ?? 1) * 2 ** (-(day - sample.day) / HALF_LIFE)
    total += weight * (sample.score - center)
    weights += weight
  }
  return center + total / weights
}

function confidenceAtOpen(estimate: Estimate, day: number): number {
  return estimate.confidence * confidenceRetention(day - estimate.day - 1)
}

function recoveryAt(estimate: Estimate | undefined, day: number): RatingHistory['progress'][number]['recovery'] {
  if (!estimate) return null
  const confidence = confidenceAtOpen(estimate, day)
  // Repeated additions of 1/10 can leave a tiny residual at whole-run boundaries.
  const runs = Math.ceil(Math.max(0, (1 - confidence) * RECOVERY_RUNS - 1e-9))
  return { confidence, runs, idleDays: Math.max(0, day - estimate.day - 1) }
}

function completedDays(runs: readonly RatingRun[], today: string): Map<number, Map<string, RatingRun[]>> {
  const byDay = new Map<number, Map<string, RatingRun[]>>()
  const sorted = runs.filter(run => run.date < today && Number.isFinite(run.score))
    .sort((a, b) => a.date.localeCompare(b.date) || a.score - b.score)
  for (const run of sorted) {
    const key = normalizeScenarioKey(run.name)
    const day = Date.parse(run.date.slice(0, 10)) / DAY_MS
    if (!key || !Number.isInteger(day)) continue
    const groups = byDay.get(day) ?? new Map<string, RatingRun[]>()
    const group = groups.get(key) ?? []
    group.push(run)
    groups.set(key, group)
    byDay.set(day, groups)
  }
  return byDay
}

/** Replay completed local days. Use UTC only for arithmetic on date labels so
 * that daylight saving transitions don't add or remove a day. */
export function aimRating(
  runs: readonly RatingRun[], today: string, modifiers: readonly string[] = DEFAULT_MODIFIERS,
  overrides: FamilyOverrides = {},
): RatingHistory {
  const byDay = completedDays(runs, today)
  const end = Date.parse(today) / DAY_MS
  const calibrated = replay(byDay, end, modifiers, overrides, CALIBRATED)
  const calibration = calibrated.days[0]
  const early = replay(byDay, calibration ? Date.parse(calibration.date) / DAY_MS + 1 : end, modifiers, overrides, PROVISIONAL)
  const anchor = early.days.at(-1)
  // Shift the entire provisional series by a constant. The calibrated replay
  // always keeps its original, independent 1,000 baseline with zero changes.
  const provisional = calibration && anchor
    ? early.days.map(day => ({ ...day, rating: 1000 + (day.rating - anchor.rating) }))
    : early.days
  return { ...calibrated, provisional, provisionalQualified: early.qualified }
}

/** Include today's plays without charging unplayed scenarios another idle day. */
export function liveRatingProgress(
  runs: readonly RatingRun[], today: string, modifiers: readonly string[], overrides: FamilyOverrides,
): RatingHistory['progress'] {
  const day = dayNumber(today)
  const throughToday = completedDays(runs, dateOfDayNumber(day + 1))
  return replay(throughToday, day + 1, modifiers, overrides, CALIBRATED, day).progress
}

function familyWeights(estimates: ReadonlyMap<string, Estimate>, day: number) {
  const weights = new Map<string, { max: number; sum: number }>()
  for (const estimate of estimates.values()) {
    const weight = confidenceAtOpen(estimate, day)
    const prior = weights.get(estimate.family) ?? { max: 0, sum: 0 }
    weights.set(estimate.family, { max: Math.max(prior.max, weight), sum: prior.sum + weight })
  }
  return weights
}

function replay(
  byDay: ReadonlyMap<number, Map<string, RatingRun[]>>, end: number, modifiers: readonly string[],
  overrides: FamilyOverrides, criteria: Criteria, recoveryDay = end,
): Pick<RatingHistory, 'days' | 'qualified' | 'progress' | 'form'> {
  const scenarios = new Map<string, Scenario>()
  const estimates = new Map<string, Estimate>()
  const familyPlays = new Map<string, number>()
  const qualified = new Set<string>()
  const days: RatingDay[] = []
  let rating = 1000
  let formState: FormState | undefined
  const trackForm = criteria === CALIBRATED && recoveryDay === end
  const first = byDay.keys().next().value ?? end
  for (let day = first; day < end; day++) {
    const groups = byDay.get(day)
    const changes: RatingChange[] = []
    // Take the day's opening weights before any variant updates. Share each
    // family's strongest confidence across all its established variants.
    const weights = groups ? familyWeights(estimates, day) : new Map<string, { max: number; sum: number }>()
    if (formState && groups) formState = updateForm(formState, rating, weights, day)
    const practice = new Map<string, number>()
    const totalWeight = Array.from(weights.values()).reduce((sum, family) => sum + family.max, 0)
    for (const [key, group] of groups ?? []) {
      const prior = scenarios.get(key) ?? {
        name: group[0].name, family: resolvedFamilyKey(key, modifiers, overrides), attempts: 0,
        familiarization: 0, gauntletVotes: 0, effectiveRuns: 0, samples: [],
      }
      const state = sampleDay(prior, group, day, familyPlays.get(prior.family) ?? 0, criteria)
      scenarios.set(key, state)
      // Require play on two distinct days even if day one filled the window.
      if (!prior.attempts || state.effectiveRuns < criteria.samples) continue

      // Provisional baselines can precede the 40th attempt. Freeze the vote
      // at baseline so we never compare scores against seconds.
      const old = estimates.get(key)
      const votes = Math.min(state.attempts, RATING_WINDOW)
      const mode = old?.mode ?? (state.gauntletVotes > votes / 2 ? 'decay' : 'raw')
      const weight = old ? confidenceAtOpen(old, day) : 1
      const score = trimmedScore(state, day)
      const after = mode === 'decay' ? 1000 - score : score
      // A non-positive average can't define a relative change. Keep the last
      // valid estimate until the window contains a usable score again.
      if (!(after > 0 && Number.isFinite(after))) continue
      let loss = old?.loss
      const family = weights.get(state.family)
      if (old && days.length && family && family.sum > 0 && totalWeight > 0) {
        const before = old.value
        const ratio = mode === 'decay' ? before / after : after / before
        const { familyPoints, points, loss: remaining } = returnChange(
          1000 * Math.log2(ratio), weight / family.sum, family.max / totalWeight, loss,
        )
        // Start tracking declines only while pre-break scores remain in
        // the window. Finish paying them back even if confidence is full.
        if (loss || state.samples.some(sample => sample.retention !== undefined)) loss = remaining
        changes.push({ name: state.name, family: state.family, mode, before, after, familyPoints, points })
        rating += points
      }
      const confidence = Math.min(state.effectiveRuns / RATING_WINDOW, weight + group.length / RECOVERY_RUNS)
      estimates.set(key, { family: state.family, day, value: after, mode, confidence, loss })
      practice.set(state.family, Math.min(DAILY_CAP, (practice.get(state.family) ?? 0) + group.length))
      qualified.add(state.family)
    }
    // Today's plays only help related variants from tomorrow onwards.
    for (const [key, group] of groups ?? []) {
      const { family } = scenarios.get(key)!
      familyPlays.set(family, (familyPlays.get(family) ?? 0) + group.length)
    }
    if (qualified.size >= criteria.families) {
      const date = dateOfDayNumber(day)
      days.push({ date, rating, changes })
      if (trackForm && practice.size) {
        if (!formState) {
          // Seed from established practice at calibration, including families
          // that qualified earlier. Don't give abandoned baselines equal say.
          practice.clear()
          for (const [key, estimate] of estimates) {
            const volume = scenarios.get(key)!.samples.reduce((sum, s) => sum + s.weight * 2 ** ((s.day - day) / HALF_LIFE), 0)
            practice.set(estimate.family, (practice.get(estimate.family) ?? 0) + volume)
          }
        }
        formState = updateForm(formState, rating, familyWeights(estimates, day + 1), day, practice)
      }
    }
  }
  const progress = Array.from(scenarios, ([key, scenario]) => ({
    name: scenario.name,
    family: scenario.family,
    qualified: estimates.has(key),
    recovery: recoveryAt(estimates.get(key), recoveryDay),
    familiarization: scenario.familiarization,
    familiarizationTarget: familiarizationTarget(scenario, familyPlays.get(scenario.family) ?? 0, criteria),
    samples: scenario.effectiveRuns,
  })).sort((a, b) => b.samples - a.samples || b.familiarization - a.familiarization)
  const form = formState && updateForm(formState, rating, familyWeights(estimates, end), end).form
  return { days, qualified: qualified.size, progress, form }
}
