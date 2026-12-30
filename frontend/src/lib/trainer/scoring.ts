import { getDatePlayed } from '../utils'
import type { ScenarioRecord } from '../../types/ipc'
import type { TargetMode } from '../benchmarks/target'
import type { ScenarioRun } from './tracker'

export type ScoringType = TargetMode | 'unknown'
export type ScoringOverride = TargetMode | 'auto'

// CSV filenames have whole-second resolution. A fixed 60s run can measure
// 59.x seconds and a gauntlet's score plus elapsed time can differ from 1000.
const TIME_TOLERANCE = 1

function classifyRun({ score, seconds }: ScenarioRun): ScoringType | 'ambiguous' {
  if (seconds == null || !Number.isFinite(seconds) || seconds <= 0) return 'unknown'
  const raw = Math.abs(seconds - 60) <= TIME_TOLERANCE
  const decay = Math.abs(score + seconds - 1000) <= TIME_TOLERANCE
  if (raw && decay) return 'ambiguous'
  if (raw) return 'raw'
  return decay ? 'decay' : 'unknown'
}

export function detectScoring(runs: readonly ScenarioRun[]): ScoringType {
  // Disk history and live updates can arrive out of order.
  let latest: ScenarioRun | undefined
  for (const run of runs) {
    if (!latest || run.ts > latest.ts) latest = run
  }
  if (!latest) return 'unknown'
  const result = classifyRun(latest)
  if (result !== 'ambiguous') return result

  // Only a run matching both formulas warrants looking for older evidence.
  let fallback: ScoringType = 'unknown'
  let fallbackTime = -Infinity
  for (const run of runs) {
    if (run.ts >= latest.ts || run.ts <= fallbackTime) continue
    const mode = classifyRun(run)
    if (mode === 'raw' || mode === 'decay') {
      fallback = mode
      fallbackTime = run.ts
    }
  }
  return fallback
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
