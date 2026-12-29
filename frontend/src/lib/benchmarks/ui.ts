// Determine the fill color used for a scenario subbar based on the highest rank
// the score has fully completed, and a fallback. Returns a CSS color string.
//
// `thresholds` is [baseline, rank0Max, rank1Max, ...] (see cellFill); rank `i`
// is fully completed once score >= thresholds[i + 1]. We highlight the highest
// such rank — i.e. the cell that is 100% filled — rather than the rank the score
// is currently progressing *toward*. Deriving this from score/thresholds (rather
// than the source's scenarioRank, which counts the in-progress band) avoids an
// off-by-one where a score just inside a band lit up the next rank's color.
// Index of the highest rank a score has *fully completed* — the largest `i` with
// score >= thresholds[i + 1] (each rank's max). Returns -1 when the score hasn't
// reached the first rank's max. This is the single source of truth for "which
// rank does this score highlight"; both the rank cells (computeFillColor) and the
// chart rank-zone overlay (rankZones) are derived from it.
export function achievedRankIndex(score: number | undefined | null, thresholds: number[] | undefined | null): number {
  const s = Number(score || 0)
  const ths = thresholds ?? []
  let achievedIdx = -1
  for (let i = 0; i + 1 < ths.length; i++) {
    if (s >= ths[i + 1]) achievedIdx = i
  }
  return achievedIdx
}

export function computeFillColor(score: number | undefined | null, thresholds: number[] | undefined | null, rankDefs: Array<{ color?: string }>, fallback = 'var(--chart-neutral)'): string {
  const achievedIdx = achievedRankIndex(score, thresholds)
  if (achievedIdx < 0) return fallback
  const idx = Math.min((rankDefs?.length ?? 0) - 1, achievedIdx)
  // Return the raw color value (usually a hex string) so the UI shows the
  // true, non-dimmed color. If the color isn't present, fall back to gray.
  return rankDefs?.[idx]?.color ?? fallback
}

import { clamp } from '../utils'

/** A rank's color for text. Some are too dark to read, so it leans toward the text color. */
export function rankTextColor(color: string | undefined): string | undefined {
  return color ? `color-mix(in srgb, ${color}, var(--text-primary))` : undefined
}

// Fraction of the first rank cell reserved for below-baseline progress. The
// baseline (thresholds[0]) is only an extrapolated estimate of the lowest
// rank's lower edge (rank0Max - avgGap), so scores beneath it have still made
// real progress toward the first rank. We map [0, baseline] into this small
// sliver and keep [baseline, rank0Max] across the remaining width — preserving
// in-band granularity while staying visible for low scores instead of clamping
// them to an invisible 0.
const FIRST_CELL_FLOOR = 0.15

// Compute fill fraction for rank cell index of a scenario
export function cellFill(index: number, score: number, thresholds: number[]): number {
  const m = thresholds?.length ?? 0
  if (m < 2) return 0
  const s = Number(score ?? 0)
  // thresholds includes baseline at [0], then rank thresholds starting at [1]
  const prev = thresholds[index] ?? 0
  const next = thresholds[index + 1] ?? prev

  if (next <= prev) {
    // Degenerate interval: treat as filled if score >= next
    return s >= next ? 1 : 0
  }

  // First cell: reserve a visible sliver for scores below the estimated
  // baseline (see FIRST_CELL_FLOOR). A non-positive baseline means there is no
  // below-baseline band, so fall through to plain proportional fill from 0.
  if (index === 0 && prev > 0) {
    if (s <= 0) return 0
    if (s < prev) return (s / prev) * FIRST_CELL_FLOOR
    const frac = (s - prev) / (next - prev)
    return Math.min(1, FIRST_CELL_FLOOR + (1 - FIRST_CELL_FLOOR) * frac)
  }

  const frac = (s - prev) / (next - prev)
  return clamp(frac, 0, 1)
}

// Overall normalized progress across ranks [0..1]
// Uses achieved rank and proximity to next threshold when available.
export function normalizedRankProgress(scenarioRank: number, score: number, thresholds: number[]): number {
  const m = thresholds?.length ?? 0
  const n = m > 0 ? m - 1 : 0
  if (n <= 0 || !Number.isFinite(score)) return 0
  const r = Math.max(0, Math.min(n, Number.isFinite(scenarioRank) ? scenarioRank : 0))
  if (r <= 0) {
    const prev = thresholds[0] ?? 0
    const next = thresholds[1] ?? prev
    const denom = next - prev
    if (denom <= 0) return 0
    const frac = Math.max(0, Math.min(1, (Number(score || 0) - prev) / denom))
    return frac * (1 / n)
  }
  if (r >= n) return 1
  const prev = thresholds[r] ?? 0
  const next = thresholds[r + 1] ?? prev
  if (next <= prev) return r / n
  const frac = Math.max(0, Math.min(1, (Number(score || 0) - prev) / (next - prev)))
  return (r + frac) / n
}

// Grid columns for shareable image:
// Scenario | Score | Rank1..N
export const gridColsShare = (count: number) => `minmax(260px,1fr) 110px ${Array.from({ length: count }).map(() => '130px').join(' ')}`
