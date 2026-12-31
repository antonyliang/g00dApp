import { median, percentile } from './scenario-stats'

export type PerformanceSignal = {
  category: 'underperforming' | 'potential' | 'inconsistent' | 'breakthrough' | 'consolidate' | 'stalled'
  opportunity: number
  evidenceQuality: number
  reason: string
  evidence: string
}

type TrainingDay = { day: number; scores: readonly number[] }

/** Chronological log performance, higher is better even for timed scenarios.
 * Compare plays within the current stretch of practice. Only PBs use older history. */
export function performanceSignals(days: readonly TrainingDay[], today: number): PerformanceSignal[] {
  const history = days.filter(d => d.day <= today && d.scores.length)
  const last = history.at(-1)
  if (!last || last.day < today - 6) return []

  let start = history.length - 1
  while (start > 0 && history[start - 1].day >= today - 41 && history[start].day - history[start - 1].day <= 14) start--
  const active = history.slice(start)
  if (active.length < 2) return []
  const plays = active.flatMap(({ day, scores }) => scores.slice(-60).map(score => ({ day, score }))).slice(-60)
  if (plays.length < 18) return []

  // Keep a reference of at least 12 plays when only 6–9 recent plays are available.
  const n = Math.min(10, plays.length - 12)
  const previous = plays.slice(-n - 30, -n)
  const current = plays.slice(-n)
  const before = previous.map(p => p.score)
  const recent = current.map(p => p.score)
  const sampleDays = new Set([...previous, ...current].map(p => p.day)).size
  if (sampleDays < 2) return []

  const typical = median(before)
  const change = median(recent) - typical
  const lower = percentile(before, 0.25)
  const recentLower = percentile(recent, 0.25)
  const spread = percentile(before, 0.75) - lower
  const recentSpread = percentile(recent, 0.75) - recentLower
  const threshold = Math.max(Math.log(1.02), 0.75 * Math.max(spread, recentSpread))
  const evidenceQuality = Math.sqrt((n / 10) * (before.length / 30)) * Math.min(1, sampleDays / 4)
  const comparison = `Last ${n} plays vs. the previous ${before.length}`
  const signals: PerformanceSignal[] = []

  // An isolated rough day can dominate a short window. Require corroboration
  // on another day unless an entire ten-play window points the same way.
  const shifted = current.filter(p => Math.sign(change) * (p.score - typical) >= threshold / 2)
  if (Math.abs(change) >= threshold && shifted.length >= 0.7 * n &&
      (shifted.length === 10 || new Set(shifted.map(p => p.day)).size >= 2)) {
    signals.push({
      category: change < 0 ? 'underperforming' : 'consolidate',
      opportunity: Math.min(1, Math.abs(change) / (3 * threshold)),
      evidenceQuality,
      reason: change < 0
        ? 'Check whether a recent dip persists after warming up.'
        : 'Repeat your recent improvement to see whether it holds across sessions.',
      evidence: `${comparison}. Median performance ${change > 0 ? '+' : ''}${(100 * Math.expm1(change)).toFixed(1)}%.`,
    })
  }

  // Look for repeated peaks amid ordinary plays. A single outlier or a
  // continuous step up at the end of the session is insufficient.
  const upper = percentile(before, 0.85)
  const upperGain = percentile(recent, 0.85) - upper
  const peakThreshold = Math.max(Math.log(1.04), spread / 2)
  const peaks = recent.filter(x => x >= upper + peakThreshold)
  if (Math.abs(change) < Math.log(1.02) && recentLower >= lower - Math.log(1.02) &&
      upperGain >= peakThreshold && peaks.length >= 2 &&
      recent.some((x, i) => i > 0 && x <= typical && recent[i - 1] >= upper + peakThreshold)) {
    signals.push({
      category: 'potential', opportunity: Math.min(1, upperGain / (3 * peakThreshold)), evidenceQuality,
      reason: 'Try to reproduce the technique behind your stronger runs.',
      evidence: `${comparison}. The 85th percentile rose ${(100 * Math.expm1(upperGain)).toFixed(1)}% while the median changed less than 2%.`,
    })
  } else if (recentSpread >= Math.max(spread * 1.75, spread + Math.log(1.06)) && !signals.length) {
    signals.push({
      category: 'inconsistent', opportunity: Math.min(1, (recentSpread - spread) / Math.log(1.2)), evidenceQuality,
      reason: 'Practice a consistent pace to narrow the gap between your runs.',
      evidence: `${comparison}. The gap between the 25th and 75th percentiles widened from ${(100 * Math.expm1(spread)).toFixed(1)}% to ${(100 * Math.expm1(recentSpread)).toFixed(1)}%.`,
    })
  }

  // A near miss is meaningful only if the PB is unusual for this scenario.
  let best = -Infinity
  for (const { scores } of history) for (const score of scores) best = Math.max(best, score)
  const near = best + Math.log(0.98) - 1e-12 // Include scores exactly 2% below the PB despite log roundoff.
  const close = recent.filter(x => x >= near).length
  if (Math.max(...recent) < best && typical < near && close >= 3 &&
      close / n >= 2 * before.filter(x => x >= near).length / before.length) {
    signals.push({
      category: 'breakthrough', opportunity: close / n, evidenceQuality,
      reason: 'Try to carry your recent near-best performances into a new personal best.',
      evidence: `${close} of your last ${n} plays came within 2% of your personal best.`,
    })
  }

  // A longer window distinguishes a stall from a brief pause. Require room
  // to improve and check both typical and strong runs for progress.
  const dayCount = new Set(plays.map(p => p.day)).size
  if (!signals.length && plays.length >= 32 && dayCount >= 3) {
    const half = Math.floor(plays.length / 2)
    const first = plays.slice(0, half).map(p => p.score)
    const second = plays.slice(-half).map(p => p.score)
    const headroom = percentile(second, 0.85) - median(second)
    if (headroom >= Math.log(1.03) && Math.abs(median(second) - median(first)) < Math.log(1.02) &&
        Math.abs(percentile(second, 0.85) - percentile(first, 0.85)) < Math.log(1.02)) {
      signals.push({
        category: 'stalled', opportunity: Math.min(1, headroom / Math.log(1.12)),
        evidenceQuality: Math.min(1, dayCount / 5) * plays.length / 60,
        reason: 'Try changing one practice cue and track whether your usual performance improves.',
        evidence: `Across two blocks of ${half} plays, the median and 85th percentile both changed less than 2%.`,
      })
    }
  }
  return signals
}
