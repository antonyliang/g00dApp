import { describe, expect, it } from 'vitest'
import { achievedRankIndex, cellFill, computeFillColor, rankTextColor } from './ui'
import { rankZoneBands } from './rankZones'

// Real-world shape from the backend: thresholds is [baseline, rank0Max, rank1Max, ...].
// This mirrors the reported "psalmTS Viscose Click" scenario where Celadon caps at
// 69 and Viridian at 75 (baseline 62). A score of 70 has *completed* Celadon (>=69)
// but not Viridian (<75), so it must highlight Celadon — not Viridian.
const THRESHOLDS = [62, 69, 75]
const CELADON = { name: 'Celadon', color: '#celadon' }
const VIRIDIAN = { name: 'Viridian', color: '#viridian' }
const RANKS = [CELADON, VIRIDIAN]

describe('achievedRankIndex (highest fully-completed rank)', () => {
  it('highlights Celadon (not Viridian) for a score of 70 — the reported off-by-one', () => {
    expect(achievedRankIndex(70, THRESHOLDS)).toBe(0)
  })

  it('treats a rank max as completing that rank (inclusive lower edge)', () => {
    // 69 == Celadon's max -> Celadon completed.
    expect(achievedRankIndex(69, THRESHOLDS)).toBe(0)
    // 75 == Viridian's max -> Viridian completed.
    expect(achievedRankIndex(75, THRESHOLDS)).toBe(1)
  })

  it('returns -1 for scores below the first rank max (no rank earned yet)', () => {
    expect(achievedRankIndex(62, THRESHOLDS)).toBe(-1)
    expect(achievedRankIndex(68, THRESHOLDS)).toBe(-1)
    expect(achievedRankIndex(0, THRESHOLDS)).toBe(-1)
  })

  it('caps at the top rank for scores beyond the last max', () => {
    expect(achievedRankIndex(80, THRESHOLDS)).toBe(1)
    expect(achievedRankIndex(1000, THRESHOLDS)).toBe(1)
  })

  it('is robust to empty/short/nullish thresholds', () => {
    expect(achievedRankIndex(70, [])).toBe(-1)
    expect(achievedRankIndex(70, [50])).toBe(-1)
    expect(achievedRankIndex(70, null)).toBe(-1)
    expect(achievedRankIndex(null, THRESHOLDS)).toBe(-1)
  })
})

describe('computeFillColor', () => {
  it('paints the Celadon color for a score of 70', () => {
    expect(computeFillColor(70, THRESHOLDS, RANKS)).toBe('#celadon')
  })

  it('paints Celadon at its max (69) and Viridian once its max (75) is reached', () => {
    expect(computeFillColor(69, THRESHOLDS, RANKS)).toBe('#celadon')
    expect(computeFillColor(74, THRESHOLDS, RANKS)).toBe('#celadon')
    expect(computeFillColor(75, THRESHOLDS, RANKS)).toBe('#viridian')
  })

  it('falls back when no rank is completed', () => {
    expect(computeFillColor(65, THRESHOLDS, RANKS)).toBe('var(--chart-neutral)')
    expect(computeFillColor(65, THRESHOLDS, RANKS, '#gray')).toBe('#gray')
  })

  it('clamps the rank index to the available rank defs', () => {
    // More thresholds than rank defs: a high score still maps to the last def.
    expect(computeFillColor(80, [62, 69, 75, 90], RANKS)).toBe('#viridian')
  })
})

describe('cellFill (progress fraction within a rank cell)', () => {
  const FLOOR = 0.15

  it('fully fills completed cells and partially fills the in-progress one', () => {
    // Score 70: Celadon cell fully filled; Viridian cell (69->75) ~1/6.
    expect(cellFill(0, 70, THRESHOLDS)).toBe(1)
    expect(cellFill(1, 70, THRESHOLDS)).toBeCloseTo((70 - 69) / (75 - 69), 5)
  })

  it('maps the first cell in-band [baseline, rank0Max] to [floor, 1]', () => {
    // Baseline 62 -> floor; rank0Max 69 -> full.
    expect(cellFill(0, 62, THRESHOLDS)).toBeCloseTo(FLOOR, 5)
    expect(cellFill(0, 65, THRESHOLDS)).toBeCloseTo(FLOOR + (1 - FLOOR) * (65 - 62) / (69 - 62), 5)
    expect(cellFill(0, 69, THRESHOLDS)).toBe(1)
  })

  it('keeps below-baseline scores visible in a reserved sliver (0, floor]', () => {
    // A score below the estimated baseline still shows proportional progress
    // rather than an invisible 0.
    const fill = cellFill(0, 50, THRESHOLDS)
    expect(fill).toBeGreaterThan(0)
    expect(fill).toBeLessThan(FLOOR)
    expect(fill).toBeCloseTo((50 / 62) * FLOOR, 5)
    // A zero score is still empty.
    expect(cellFill(0, 0, THRESHOLDS)).toBe(0)
  })

  it('fills the first cell straight from 0 when there is no baseline band', () => {
    // baseline 0 -> no reserved sliver; plain proportional fill.
    expect(cellFill(0, 25, [0, 50, 75])).toBeCloseTo(0.5, 5)
    expect(cellFill(0, 0, [0, 50, 75])).toBe(0)
  })

  it('clamps to [0, 1]', () => {
    expect(cellFill(0, 1000, THRESHOLDS)).toBe(1)
    expect(cellFill(1, 100, THRESHOLDS)).toBe(1)
  })
})

describe('rankZoneBands (chart rank-zone overlay)', () => {
  it('owns [rankMax, nextRankMax): Celadon=[69,75), Viridian=[75,top)', () => {
    expect(rankZoneBands(RANKS.length, THRESHOLDS)).toEqual([
      { start: 69, end: 75 },
      { start: 75, end: null },
    ])
  })

  it('skips ranks that have no threshold', () => {
    // 3 ranks but only thresholds for two maxes -> third band is null.
    expect(rankZoneBands(3, THRESHOLDS)).toEqual([
      { start: 69, end: 75 },
      { start: 75, end: null },
      null,
    ])
  })
})

describe('cells and chart overlay agree on which rank a score highlights', () => {
  // The zone band a score lands in must equal achievedRankIndex for that score,
  // so the Benchmarks rank cells and the metrics-chart zones never disagree.
  const bandIndexForScore = (score: number): number => {
    const bands = rankZoneBands(RANKS.length, THRESHOLDS)
    for (let i = bands.length - 1; i >= 0; i--) {
      const b = bands[i]
      if (b && score >= b.start) return i
    }
    return -1
  }

  it('matches across the relevant score range', () => {
    for (let score = 60; score <= 90; score++) {
      expect(bandIndexForScore(score)).toBe(achievedRankIndex(score, THRESHOLDS))
    }
  })
})

it('rankTextColor blends a rank color into the text color, leaving no color alone', () => {
  expect(rankTextColor('#555')).toBe('color-mix(in srgb, #555, var(--text-primary))')
  expect([undefined, ''].map(rankTextColor)).toEqual([undefined, undefined])
})
