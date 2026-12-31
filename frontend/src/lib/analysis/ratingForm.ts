import { dateOfDayNumber } from './training'

export const RECALIBRATION_THRESHOLD = 0.8
export const MIN_RETURN_DAYS = 3
export const MIN_RETURN_COVERAGE = 0.6

export const HALF_LIFE = 30
export const RATING_GRACE_DAYS = 28

export function confidenceRetention(idleDays: number): number {
  return 2 ** (-Math.max(0, idleDays - RATING_GRACE_DAYS) / HALF_LIFE)
}

type Recovery = {
  preBreak: number
  low: number
  returnDate?: string
  recoveredDate?: string
  trainingDays: number
  coverage: number
}

export type RatingForm = {
  status: 'calibrated' | 'recalibrating'
  confidence: number
  peak: number
  recovery?: Recovery
}

export type FormState = {
  form: RatingForm
  lastPractice: number
  profile: ReadonlyMap<string, number>
  covered: ReadonlySet<string>
}

type Weights = ReadonlyMap<string, { max: number }>

// Each rated day replaces 1/28 of the reference mix. Time off cannot erase
// the evidence needed on return. A sustained change in routine can replace it.
function practiceMix(previous: ReadonlyMap<string, number>, practice: ReadonlyMap<string, number>): Map<string, number> {
  const total = [...practice.values()].reduce((sum, count) => sum + count, 0)
  const share = previous.size ? 1 / 28 : 1
  const profile = new Map<string, number>()
  for (const [family, weight] of previous) profile.set(family, weight * (1 - share))
  for (const [family, count] of practice) profile.set(family, (profile.get(family) ?? 0) + share * count / total)
  return profile
}

/** Sample before each rated session and after it, plus today's opening.
 * A return day requires a valid estimate update, never just a calendar tick. */
export function updateForm(
  prior: FormState | undefined, rating: number, weights: Weights,
  day: number, practice?: ReadonlyMap<string, number>,
): FormState {
  const previous = prior?.profile ?? new Map<string, number>()
  const profile = practice ? practiceMix(previous, practice) : previous
  let confidence = 0
  for (const [family, share] of profile) confidence += share * (weights.get(family)?.max ?? 0)
  confidence = Math.min(1, confidence)
  const uncertain = confidence < RECALIBRATION_THRESHOLD - 1e-9
  let covered = prior?.covered ?? new Set<string>()
  let recovery = prior?.form.recovery
  // If a second long break interrupts a return, count fresh evidence again.
  const interrupted = prior && !practice && confidenceRetention(day - prior.lastPractice - 1) < RECALIBRATION_THRESHOLD && uncertain
  const returning = prior?.form.status === 'recalibrating' && !interrupted
  if (!returning && uncertain) {
    recovery = { preBreak: rating, low: rating, trainingDays: 0, coverage: 0 }
    covered = new Set()
  }
  if (returning && recovery && practice) {
    covered = new Set([...covered, ...practice.keys()])
    let coverage = 0
    for (const family of covered) coverage += profile.get(family) ?? 0
    recovery = {
      ...recovery, returnDate: recovery.returnDate ?? dateOfDayNumber(day),
      trainingDays: recovery.trainingDays + 1, coverage: Math.min(1, coverage),
    }
  }
  if (practice && recovery?.returnDate && !recovery.recoveredDate) {
    if (rating < recovery.low && (returning || recovery.low < recovery.preBreak)) {
      recovery = { ...recovery, low: rating }
    } else if (recovery.low < recovery.preBreak - 1e-9 && rating >= recovery.preBreak - 1e-9) {
      recovery = { ...recovery, recoveredDate: dateOfDayNumber(day) }
    }
  }
  const insufficient = returning && recovery && (recovery.trainingDays < MIN_RETURN_DAYS || recovery.coverage < MIN_RETURN_COVERAGE - 1e-9)
  return {
    profile, covered, lastPractice: practice || !prior ? day : prior.lastPractice,
    form: {
      status: uncertain || insufficient ? 'recalibrating' : 'calibrated',
      confidence, peak: Math.max(prior?.form.peak ?? rating, rating), recovery,
    },
  }
}

// Keep the unweighted decline and its actual costs. Confidence can recover
// faster than performance, so valuing the rebound at today's share would
// create points even when the player simply returns to the same score.
export type ReturnLoss = { distance: number; familyPoints: number; points: number }

export function returnChange(
  delta: number, variantShare: number, familyShare: number, loss?: ReturnLoss,
): { familyPoints: number; points: number; loss?: ReturnLoss } {
  const recovered = loss ? Math.min(Math.max(0, delta), loss.distance) : 0
  const fraction = loss ? recovered / loss.distance : 0
  const fresh = (delta - recovered) * variantShare
  const familyPoints = fresh + fraction * (loss?.familyPoints ?? 0)
  const points = fresh * familyShare + fraction * (loss?.points ?? 0)
  const distance = (loss?.distance ?? 0) - delta
  return {
    familyPoints, points,
    loss: distance > 1e-9 ? {
      distance, familyPoints: (loss?.familyPoints ?? 0) - familyPoints, points: (loss?.points ?? 0) - points,
    } : undefined,
  }
}
