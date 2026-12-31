import type { BenchmarkWeakness } from '../benchmarks/weaknesses'
import { performanceSignals, type PerformanceSignal } from './performanceSignals'
import { detectScoring } from '../trainer/scoring'
import { normalizeScenarioKey } from '../utils'
import { liveRatingProgress, RATING_GRACE_DAYS, RATING_WINDOW, type RatingHistory, type RatingRun } from './aimRating'
import { DEFAULT_MODIFIERS, type FamilyOverrides } from './scenarioModifiers'
import { median, percentile } from './scenario-stats'
import { dayNumber } from './training'

export type InsightCategory = PerformanceSignal['category'] | 'relative' | 'neglected'
  | 'regression' | 'recalibrate' | 'plateau' | 'momentum' | 'consistency' | 'baseline' | 'imbalance' | 'transfer'
export type TrainingFocus = 'balanced' | 'weaknesses' | 'recalibrate' | 'momentum'
export type TrainingInsight = {
  id: string
  category: InsightCategory
  family: string
  name: string
  variants: string[]
  reason: string
  evidence: string
  variantEvidence?: ReadonlyMap<string, string>
  confidence: 'medium' | 'high'
  priority: number
}

// Repeated practice across days and weeks matters more than a single burst.
// Interest halves every two months away, even when confidence keeps falling.
export function practiceRelevance(days: readonly number[], today: number): number {
  if (!days.length) return 0
  const last = days[days.length - 1]
  const weeks = new Set(days.map(day => Math.floor((last - day) / 7)))
  const regularity = 0.5 + 0.25 * Math.min(1, days.length / 12) + 0.25 * Math.min(1, weeks.size / 6)
  return regularity * 2 ** (-(today - last) / 60)
}

type Variant = RatingHistory['progress'][number]
type Session = { day: number; scores: number[]; runs: number; typical: number; gap: number }

const RECALIBRATION_CUTOFF = 0.8

function recoveryEvidence(recovery: NonNullable<Variant['recovery']>): string {
  const { confidence, runs, idleDays } = recovery
  // Avoid rounding a still-eligible variant up to the cutoff on its card.
  const percent = Math.min(RECALIBRATION_CUTOFF * 100 - 1, Math.round(100 * confidence))
  const context = idleDays > RATING_GRACE_DAYS
    ? `${idleDays} idle days · ${percent}% confidence`
    : `${percent}% confidence after returning`
  return `${context}\nAim for ${runs} ${runs === 1 ? 'play' : 'plays'} to restore full confidence`
}

function sessionsFor(runs: RatingRun[]): Session[] {
  const votes = runs.slice(0, RATING_WINDOW)
  const timed = votes.filter(({ score, seconds }) =>
    detectScoring([{ score, seconds, ts: 0, cm360: null }]) === 'decay').length > votes.length / 2
  const days = new Map<number, number[]>()
  for (const run of runs) {
    const day = dayNumber(run.date.slice(0, 10))
    const value = timed ? 1000 - run.score : run.score
    if (!(value > 0)) continue
    const scores = days.get(day) ?? []
    // All trends use within-variant log ratios. A shorter gauntlet is better.
    scores.push(timed ? -Math.log(value) : Math.log(value))
    days.set(day, scores)
  }
  return Array.from(days, ([day, scores]) => {
    const typical = median(scores)
    return { day, scores, runs: scores.length, typical, gap: percentile(scores, 0.85) - typical }
  })
}

// Compare equally sized blocks of training days. One long session or personal
// best cannot establish a trend. The threshold scales with day-to-day noise.
function trendFor(sessions: Session[]) {
  const n = Math.min(5, Math.floor(sessions.length / 2))
  if (n < 3) return null
  const previous = sessions.slice(-2 * n, -n).map(s => s.typical)
  const recent = sessions.slice(-n).map(s => s.typical)
  const before = median(previous)
  const after = median(recent)
  const change = after - before
  const noise = 1.4826 * Math.max(
    median(previous.map(x => Math.abs(x - before))),
    median(recent.map(x => Math.abs(x - after))),
  )
  const threshold = Math.max(Math.log(1.03), 2 * noise)
  const sustained = recent.filter(x => Math.sign(change) * (x - before) >= threshold).length >= Math.ceil(n * 0.75)
  return { change, noise, n, sustained, start: sessions[sessions.length - 2 * n].day }
}

export function trainingInsights(
  runs: readonly RatingRun[], today: string, modifiers: readonly string[] = DEFAULT_MODIFIERS,
  overrides: FamilyOverrides = {}, weaknesses: ReadonlyMap<string, BenchmarkWeakness> = new Map(),
): TrainingInsight[] {
  const progress = liveRatingProgress(runs, today, modifiers, overrides)
  const currentDay = dayNumber(today)
  const end = currentDay + 1
  const byName = new Map<string, RatingRun[]>()
  for (const run of runs) {
    const day = dayNumber(run.date.slice(0, 10))
    if (day >= end || !Number.isFinite(run.score) || !Number.isInteger(day)) continue
    const key = normalizeScenarioKey(run.name)
    const group = byName.get(key) ?? []
    group.push(run)
    byName.set(key, group)
  }
  const families = new Map<string, Variant[]>()
  for (const variant of progress) {
    const members = families.get(variant.family) ?? []
    members.push(variant)
    families.set(variant.family, members)
  }

  // Compare the last fortnight with the preceding four weeks. The denominator
  // is actual practice volume, independent of score or variant difficulty.
  let recentTotal = 0
  let priorTotal = 0
  const groups = Array.from(families, ([family, members]) => {
    let recent = 0
    let prior = 0
    const priorDays = new Set<number>()
    const profiles = members.flatMap(variant => {
      const runs = byName.get(normalizeScenarioKey(variant.name)) ?? []
      const days = sessionsFor(runs.sort((a, b) => a.date.localeCompare(b.date) || a.score - b.score))
      const last = days.at(-1)
      if (!last) return []
      for (const { day, runs } of days) {
        if (day >= end - 14) recent += runs
        else if (day >= end - 42) {
          prior += runs
          priorDays.add(day)
        }
      }
      const sessions = days.filter(s => s.day >= end - 28 && s.runs >= 3)
      // Weekly practice can produce six comparable days without fitting in four weeks.
      // Only extend the comparison when the recent half still spans three active weeks or less.
      const comparison = sessions.length < 6 && (sessions.at(-3)?.day ?? -Infinity) >= end - 21
        ? days.filter(s => s.day >= end - 42 && s.runs >= 3).slice(-6)
        : sessions
      const active = (sessions.at(-1)?.day ?? -Infinity) >= end - 7
      const trend = active ? trendFor(comparison) : null
      const familiar = days.filter(s => s.runs >= 3).length >= 3
      const relevance = practiceRelevance(days.map(s => s.day), currentDay)
      return [{ ...variant, last: last.day, sessions, active, trend, familiar, days, relevance }]
    }).sort((a, b) => b.last - a.last || b.samples - a.samples || a.name.localeCompare(b.name))
    recentTotal += recent
    priorTotal += prior
    return { family, members, profiles, recent, prior, priorDays }
  })

  const results = new Map<string, TrainingInsight>()
  for (const { family, members, profiles, recent, prior, priorDays } of groups) {
    if (!profiles.length) continue
    const variants = members.map(v => v.name)
    // Keep one actionable suggestion per family and category, preferring
    // stronger evidence and then the more recently practiced variant.
    const suggest = (
      category: InsightCategory, profile: typeof profiles[number], opportunity: number, evidenceQuality: number,
      reason: string, evidence: string, variantEvidence?: TrainingInsight['variantEvidence'],
    ) => {
      const { name, relevance } = profile
      const id = JSON.stringify([family, category])
      const existing = results.get(id)
      const score = opportunity * evidenceQuality * relevance
      if (existing && existing.priority >= score) return
      results.set(id, {
        id, family, category, name, reason, evidence, variantEvidence,
        // A sibling without its own baseline cannot recover confidence.
        variants: variantEvidence ? [...variantEvidence.keys()] : variants,
        priority: score, confidence: evidenceQuality >= 0.8 ? 'high' : 'medium',
      })
    }
    if (recentTotal >= 30 && priorTotal >= 60 && priorDays.size >= 4 &&
      prior / priorTotal >= 0.1 && recent / recentTotal < 0.5 * prior / priorTotal) {
      const lostShare = 1 - (recent / recentTotal) / (prior / priorTotal)
      suggest('imbalance', profiles[0], lostShare, Math.min(1, priorDays.size / 7),
        'Revisit a family that has dropped out of your usual rotation.',
        `Share of practice fell from ${Math.round(100 * prior / priorTotal)}% over four weeks to ${Math.round(100 * recent / recentTotal)}% in the last two weeks.`)
    }
    const established = profiles.filter(p => p.qualified)
    // The strongest established variant determines this family's current confidence.
    // A recent return can leave it below full confidence even within the grace period.
    const strongest = established.sort((a, b) => (b.recovery?.confidence ?? 0) - (a.recovery?.confidence ?? 0))[0]
    // Allow for roundoff when several days of recovery add up to exactly 80%.
    if (strongest?.recovery && strongest.recovery.confidence < RECALIBRATION_CUTOFF - 1e-9) {
      const evidence = new Map(established.flatMap(v => v.recovery ? [[v.name, recoveryEvidence(v.recovery)] as const] : []))
      // A stale estimate is a reason to check in. Losing more confidence
      // doesn't increase the expected training benefit.
      suggest('recalibrate', strongest, 0.45, 1,
        'Check your current level after a break. Spread the plays across days if you like. Each variant builds confidence separately.',
        evidence.get(strongest.name)!, evidence)
    }
    for (const profile of profiles) {
      const { name, samples, sessions, last, active, trend, days } = profile
      const weakness = weaknesses.get(normalizeScenarioKey(name))
      if (weakness) {
        suggest('relative', profile, weakness.opportunity, weakness.evidenceQuality, weakness.reason, weakness.evidence)
      }
      // Require both historical difficulty and continued practice elsewhere.
      // A break from training alone is not evidence of a neglected weakness.
      if (last < end - 14 && recentTotal >= 30) {
        const previous = trendFor(days.filter(s => s.day > last - 42 && s.runs >= 3))
        if (previous?.sustained && previous.change < 0) {
          suggest('neglected', profile, Math.min(1, -previous.change / 0.12), 0.5 + previous.n / 10,
            'Revisit a past difficulty and check whether it still needs work.',
            `Typical performance fell ${(-100 * Math.expm1(previous.change)).toFixed(1)}% before a ${currentDay - last}-day break. You’ve continued practicing other scenarios.`)
        }
      }
      if (!established.length && samples >= RATING_WINDOW - 8 && samples < RATING_WINDOW && last >= end - 14) {
        suggest('baseline', profile, 0.5, samples / RATING_WINDOW, 'Finish collecting a reliable baseline for this family.',
          `${samples} of ${RATING_WINDOW} effective runs recorded after familiarization.`)
      }
      const gaps = sessions.filter(s => s.runs >= 6).map(s => s.gap)
      const consistency = active && gaps.length >= 4 && gaps.filter(gap => gap >= Math.log(1.1)).length >= Math.ceil(gaps.length * 0.75)
      const volume = sessions.reduce((sum, s) => sum + Math.min(8, s.runs), 0)
      const plateau = trend && volume >= 48 && sessions.length >= 8 && Math.abs(trend.change) < Math.log(1.02) && trend.noise <= Math.log(1.04)
      for (const signal of performanceSignals(days, currentDay)) {
        // Prefer the sustained version when both windows tell the same story.
        if ((signal.category === 'underperforming' && trend?.sustained && trend.change < 0) ||
          (signal.category === 'consolidate' && trend?.sustained && trend.change > 0) ||
          (signal.category === 'inconsistent' && consistency) ||
          (signal.category === 'stalled' && (plateau || consistency))) continue
        suggest(signal.category, profile, signal.opportunity, signal.evidenceQuality, signal.reason, signal.evidence)
      }
      if (consistency) {
        suggest('consistency', profile, Math.min(1, median(gaps) / 0.2), Math.min(1, 0.4 + gaps.length / 12),
          'Work toward repeating your stronger runs more consistently.',
          `The daily 85th percentile beat the median by a typical ${(100 * Math.expm1(median(gaps))).toFixed(1)}% across ${gaps.length} days.`)
      }
      if (!trend) continue
      const { n, change, noise, sustained, start } = trend
      const evidence = `Typical performance ${change >= 0 ? '+' : ''}${(100 * Math.expm1(change)).toFixed(1)}% across two blocks of ${n} training days.`
      const quality = 0.5 + n / 10
      const strength = 1 - Math.exp(-Math.abs(change) / Math.max(0.08, 3 * noise))
      if (sustained && change < 0) {
        suggest('regression', profile, strength, quality, 'Review your technique after a sustained dip beyond your usual variation.', evidence)
      }
      if (sustained && change > 0) {
        suggest('momentum', profile, strength, quality, 'Repeat a recent gain to see whether it holds.', evidence)
        const sibling = profiles.find(p => p.name !== name && p.trend && p.last >= start &&
          p.trend.start <= sessions[sessions.length - n].day && p.trend.change < change - Math.max(Math.log(1.05), 2 * p.trend.noise))
        if (sibling?.trend) {
          suggest('transfer', sibling, Math.min(1, (change - sibling.trend.change) / 0.15), Math.min(quality, 0.5 + sibling.trend.n / 10),
            'Check whether progress carries over to another variant.',
            `${name} improved ${(100 * Math.expm1(change)).toFixed(1)}%. ${sibling.name} changed ${(100 * Math.expm1(sibling.trend.change)).toFixed(1)}% over its own recent training days.`)
        } else {
          const stale = profiles.find(p => p.name !== name && p.familiar && p.last < start && p.last < end - 14)
          if (stale) {
            suggest('transfer', stale, strength, 0.6,
              'Test whether recent gains carry over to a variant you have not revisited.',
              `${name} improved ${(100 * Math.expm1(change)).toFixed(1)}%. ${stale.name} was last played ${currentDay - stale.last} days ago, before that gain.`)
          }
        }
      }
      if (plateau) {
        suggest('plateau', profile, Math.min(1, volume / 100), quality, 'Try a different practice cue after a stretch of steady results.',
          `${sessions.length} training days in four weeks. ${evidence}`)
      }
    }
  }
  return [...results.values()].sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id))
}

const focusCategories: Record<Exclude<TrainingFocus, 'balanced'>, InsightCategory[]> = {
  weaknesses: ['regression', 'consistency', 'plateau', 'imbalance', 'transfer',
    'underperforming', 'inconsistent', 'stalled', 'relative', 'neglected'],
  recalibrate: ['recalibrate', 'baseline'],
  momentum: ['momentum', 'consolidate', 'potential', 'breakthrough'],
}

/** Manual swaps retain all eligible scenarios, including the full recalibration list. */
export function trainingMenuOptions(eligible: readonly TrainingInsight[], focus: TrainingFocus): TrainingInsight[] {
  const candidates = eligible.filter(item => focus === 'balanced' || focusCategories[focus].includes(item.category))
    .sort((a, b) => b.priority - a.priority)
  const names = new Set<string>()
  return candidates.filter(item => {
    const key = normalizeScenarioKey(item.name)
    if (names.has(key)) return false
    names.add(key)
    return true
  })
}

export function trainingMenu(
  eligible: readonly TrainingInsight[], focus: TrainingFocus, limit: number, uniqueFamilies: boolean,
): TrainingInsight[] {
  const candidates = trainingMenuOptions(eligible, focus)
  const chosen: TrainingInsight[] = []
  const families = new Set<string>()
  for (const item of candidates) {
    if (chosen.length >= limit) break
    if (uniqueFamilies && families.has(item.family)) continue
    chosen.push(item)
    families.add(item.family)
  }
  return chosen
}
