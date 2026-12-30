import { normalizeScenarioKey } from '../utils'
import type { RatingHistory } from './aimRating'
import reference from './diamondReference.json'

// Offline pilot, 2026-12-30. Median of positive leaderboard bests per scenario
// among 99 players listed as Voltaic S5 Diamond and independently confirmed
// with the app's Intermediate energy calculation. No player data is shipped.
const byScenario = new Map(reference.map(row => [normalizeScenarioKey(row.name), row]))

export const REFERENCE_COUNT = byScenario.size
export const MIN_COMPARISONS = 10

/** A separate snapshot, never a term in personal Aim Rating. Compare the most
 * recent sustained estimate to the corresponding median personal best. */
export function diamondComparison(progress: RatingHistory['progress']) {
  const matches = progress.flatMap(({ name, estimate }) => {
    const ref = byScenario.get(normalizeScenarioKey(name))
    if (!ref || !estimate) return []
    const { score, mode, date } = estimate
    const ratio = mode === 'decay' ? (1000 - ref.median) / (1000 - score) : score / ref.median
    if (!(ratio > 0 && Number.isFinite(ratio))) return []
    return [{ ...ref, date, score, mode, ratio }]
  }).sort((a, b) => a.benchmark.localeCompare(b.benchmark) || a.name.localeCompare(b.name))

  // Average log ratios, so score units and differing play counts cannot
  // dominate. The comparison scale has its own origin, independent of history.
  const index = matches.length < MIN_COMPARISONS ? null
    : 1000 + 1000 * matches.reduce((sum, row) => sum + Math.log2(row.ratio), 0) / matches.length
  return { matches, index }
}
