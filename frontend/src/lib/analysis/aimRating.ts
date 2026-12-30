import { detectScoring } from '../trainer/scoring'
import { normalizeScenarioKey } from '../utils'

export const RATING_START_SCENARIOS = 10
export const RATING_WINDOW = 40
const DAILY_CAP = 8
const TRIM = 2
const HALF_LIFE = 30
const GRACE_DAYS = 28
const RECOVERY_RUNS = 20
const DAY_MS = 86_400_000

/** Local filename time, YYYY-MM-DD HH:MM:SS. No sensitivity adjustment. */
export type RatingRun = { name: string; date: string; score: number; seconds?: number }
export type RatingChange = {
  name: string
  points: number
  mode: 'raw' | 'decay'
  /** Scores for raw scenarios, seconds for gauntlets (lower is better). */
  before: number
  after: number
}
export type RatingDay = { date: string; rating: number; changes: RatingChange[] }
export type ScenarioEstimate = {
  date: string
  score: number
  mode: RatingChange['mode']
}
export type RatingHistory = {
  days: RatingDay[]
  qualified: number
  progress: { name: string; familiarization: number; samples: number; estimate?: ScenarioEstimate }[]
}

type Sample = { day: number; score: number }
type Scenario = { name: string; familiarization: number; gauntletVotes: number; samples: Sample[] }
type Estimate = { day: number; value: number; confidence: number; mode: RatingChange['mode'] }

function sampleDay(previous: Scenario, runs: RatingRun[], day: number): Scenario {
  // Freeze scoring mode using the first 40 attempts. An ambiguous or missing
  // duration doesn't count as evidence of gauntlet scoring.
  const warmup = runs.slice(0, RATING_WINDOW - previous.familiarization)
  const votes = warmup.filter(({ score, seconds }) =>
    detectScoring([{ score, seconds, ts: 0, cm360: null }]) === 'decay',
  ).length

  const eligible = runs.slice(warmup.length)
  // Sample the midpoint of each equal time-order bucket without looking at scores.
  const selected = eligible.length <= DAILY_CAP ? eligible : Array.from(
    { length: DAILY_CAP }, (_, i) => eligible[Math.floor((i + 0.5) * eligible.length / DAILY_CAP)],
  )
  return {
    name: previous.name,
    familiarization: previous.familiarization + warmup.length,
    gauntletVotes: previous.gauntletVotes + votes,
    samples: [...previous.samples, ...selected.map(({ score }) => ({ day, score }))].slice(-RATING_WINDOW),
  }
}

function trimmedScore(samples: Sample[], day: number): number {
  const kept = [...samples].sort((a, b) => a.score - b.score).slice(TRIM, -TRIM)
  // Preserve exactly flat windows as weights change, avoiding phantom gains.
  if (kept[0].score === kept[kept.length - 1].score) return kept[0].score
  // Center scores so a constant window stays exactly flat as its weights change.
  const center = kept[0].score
  let total = 0
  let weights = 0
  for (const sample of kept) {
    const weight = 2 ** (-(day - sample.day) / HALF_LIFE)
    total += weight * (sample.score - center)
    weights += weight
  }
  return center + total / weights
}

function confidenceAtOpen(estimate: Estimate, day: number): number {
  const idleDays = day - estimate.day - 1
  return estimate.confidence * 2 ** (-Math.max(0, idleDays - GRACE_DAYS) / HALF_LIFE)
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
export function aimRating(runs: readonly RatingRun[], today: string): RatingHistory {
  const byDay = completedDays(runs, today)
  const scenarios = new Map<string, Scenario>()
  const estimates = new Map<string, Estimate>()
  const days: RatingDay[] = []
  let rating = 1000
  const end = Date.parse(today) / DAY_MS
  const first = byDay.keys().next().value ?? end
  for (let day = first; day < end; day++) {
    const groups = byDay.get(day)
    const changes: RatingChange[] = []
    // The denominator includes every previously qualified scenario, even
    // unplayed ones. New baselines and restored confidence only affect later days.
    let totalWeight = 0
    if (groups) {
      for (const estimate of estimates.values()) totalWeight += confidenceAtOpen(estimate, day)
    }
    for (const [key, group] of groups ?? []) {
      const prior = scenarios.get(key) ?? { name: group[0].name, familiarization: 0, gauntletVotes: 0, samples: [] }
      const state = sampleDay(prior, group, day)
      scenarios.set(key, state)
      if (state.samples.length < RATING_WINDOW) continue

      const mode = state.gauntletVotes > RATING_WINDOW / 2 ? 'decay' : 'raw'
      const score = trimmedScore(state.samples, day)
      const after = mode === 'decay' ? 1000 - score : score
      // A non-positive average can't define a relative change. Keep the last
      // valid estimate until the window contains a usable score again.
      if (!(after > 0 && Number.isFinite(after))) continue
      const old = estimates.get(key)
      const weight = old ? confidenceAtOpen(old, day) : 1
      if (old && days.length && totalWeight > 0) {
        const before = old.value
        const ratio = mode === 'decay' ? before / after : after / before
        const points = 1000 * Math.log2(ratio) * weight / totalWeight
        changes.push({ name: state.name, mode, before, after, points })
        rating += points
      }
      estimates.set(key, { day, mode, value: after, confidence: Math.min(1, weight + group.length / RECOVERY_RUNS) })
    }
    if (estimates.size >= RATING_START_SCENARIOS) {
      days.push({ date: new Date(day * DAY_MS).toISOString().slice(0, 10), rating, changes })
    }
  }
  // Share the last valid window with the optional benchmark comparison. This
  // includes scenarios whose baseline is set but which have no later changes.
  const progress = Array.from(scenarios, ([key, { name, familiarization, samples }]) => {
    const last = estimates.get(key)
    const entry = { name, familiarization, samples: samples.length }
    if (!last) return entry
    return { ...entry, estimate: {
      date: new Date(last.day * DAY_MS).toISOString().slice(0, 10),
      score: last.mode === 'decay' ? 1000 - last.value : last.value,
      mode: last.mode,
    } }
  }).sort((a, b) => b.samples - a.samples || b.familiarization - a.familiarization)
  return { days, qualified: estimates.size, progress }
}
