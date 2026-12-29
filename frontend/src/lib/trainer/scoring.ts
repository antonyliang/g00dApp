import { getDatePlayed } from '../utils'
import type { ScenarioRecord } from '../../types/ipc'
import type { TargetMode } from '../benchmarks/target'
import type { ScenarioRun } from './tracker'

export type ScoringType = TargetMode | 'unknown'
export type ScoringOverride = TargetMode | 'auto'

// CSV filenames have whole-second resolution. A fixed 60s run can measure
// 59.x seconds and a gauntlet's score plus elapsed time can differ from 1000.
const TIME_TOLERANCE = 1

export function detectScoring(runs: readonly ScenarioRun[]): ScoringType {
  let count = 0
  let fastest = Infinity
  let slowest = 0
  let decay = true
  for (const { score, seconds } of runs) {
    if (seconds == null || !Number.isFinite(seconds) || seconds <= 0) continue
    count++
    fastest = Math.min(fastest, seconds)
    slowest = Math.max(slowest, seconds)
    decay &&= Math.abs(score + seconds - 1000) <= TIME_TOLERANCE
  }
  if (count < 3) return 'unknown'
  // Scores near 940 on a timed scenario could match either model.
  if (decay) return slowest - fastest > 2 * TIME_TOLERANCE ? 'decay' : 'unknown'
  return fastest >= 60 - TIME_TOLERANCE && slowest <= 60 + TIME_TOLERANCE ? 'raw' : 'unknown'
}

export function toRun(rec: ScenarioRecord): ScenarioRun | null {
  const score = Number(rec.stats?.['Score'] ?? NaN)
  const ts = Date.parse(getDatePlayed(rec.stats))
  if (!Number.isFinite(score) || !Number.isFinite(ts)) return null
  // The watcher writes 0 for sensitivity scales it cannot convert, so 0 means
  // "unknown" rather than a real 0 cm/360.
  const rawCm = Number(rec.stats?.['cm/360'] ?? NaN)
  // Duration defaults to 60 when the watcher lacks a start. Exclude
  // synthetic values as well as Fight Time, which measures active combat.
  const elapsed = Number(rec.stats.Duration) - Number(rec.stats['Pause Duration'] ?? 0)
  const seconds = rec.stats['Challenge Start'] && elapsed > 0 ? elapsed : undefined
  return { score, ts, seconds, cm360: Number.isFinite(rawCm) && rawCm > 0 ? rawCm : null }
}
