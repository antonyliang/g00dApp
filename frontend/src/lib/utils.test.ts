import { describe, expect, it } from 'vitest'
import { formatDate, formatFraction, formatPercent, formatUiValueForLabel, normalizePlayCounts, normalizeScenarioKey, playCountFor, pluralize } from './utils'

describe('normalizeScenarioKey', () => {
  it('matches a decorative-prefixed filename name with the bare API name', () => {
    // The reported bug: local stat filename "✦ ADAD Trance" vs API "ADAD Trance".
    expect(normalizeScenarioKey('✦ ADAD Trance')).toBe(normalizeScenarioKey('ADAD Trance'))
  })

  it('is case-insensitive and whitespace-tolerant', () => {
    expect(normalizeScenarioKey('VT Ground Intermediate S5'))
      .toBe(normalizeScenarioKey('  vt   ground intermediate s5 '))
  })

  it('strips leading symbols and surrounding whitespace', () => {
    expect(normalizeScenarioKey('✦ Dynamic Micro Hell')).toBe('dynamic micro hell')
    expect(normalizeScenarioKey('  Air Tracking 180  ')).toBe('air tracking 180')
  })

  it('keeps distinct scenarios distinct', () => {
    expect(normalizeScenarioKey('1w3ts')).not.toBe(normalizeScenarioKey('1w4ts'))
  })

  it('is safe for empty/nullish input', () => {
    expect(normalizeScenarioKey('')).toBe('')
    // @ts-expect-error exercising runtime robustness
    expect(normalizeScenarioKey(undefined)).toBe('')
  })
})

describe('normalizePlayCounts', () => {
  it('makes a raw filename-keyed count findable by its API name', () => {
    const counts = normalizePlayCounts(Object.entries({ '✦ ADAD Trance': 12 }))
    expect(playCountFor(counts, 'ADAD Trance')).toBe(12)
  })

  it('sums names that collapse to the same key rather than shadowing one', () => {
    const counts = normalizePlayCounts(Object.entries({ '✦ ADAD Trance': 12, 'adad trance': 3 }))
    expect(playCountFor(counts, 'ADAD Trance')).toBe(15)
  })

  it('takes a Map straight, since one is already iterable as entries', () => {
    const counts = normalizePlayCounts(new Map([['✦ ADAD Trance', 4]]))
    expect(playCountFor(counts, 'ADAD Trance')).toBe(4)
  })

  it('reports nothing for a scenario that was never played', () => {
    expect(playCountFor(normalizePlayCounts([]), 'Tile Frenzy')).toBe(0)
  })

  it('is safe for a missing payload', () => {
    // @ts-expect-error exercising runtime robustness
    expect(normalizePlayCounts(undefined).size).toBe(0)
  })
})

import { formatMmSs } from './utils'
describe('formatMmSs rounding', () => {
  it('carries rounded seconds into the minute', () => {
    expect(formatMmSs(59.999, 2)).toBe('1:00.00')
    expect(formatMmSs(119.999, 2)).toBe('2:00.00')
    expect(formatMmSs(3.45, 2)).toBe('0:03.45')
    expect(formatMmSs(-1, 2)).toBe('0:00.00')
  })
})

describe('formatDate', () => {
  it('formats the calendar date as written, whatever the timezone', () => {
    expect(formatDate('2026-01-01')).toBe('Jan 1, 2026')
    expect(formatDate('2025-12-31', { month: 'short', day: 'numeric' })).toBe('Dec 31')
  })
})

describe('pluralize', () => {
  it('adds an s except for exactly one', () => {
    expect([0, 1, 1200].map(n => pluralize(n, 'run'))).toEqual(['0 runs', '1 run', '1,200 runs'])
  })
})

describe('percentage formatters', () => {
  it('scales fractions, including those outside 0..1', () => {
    expect([0, 0.004, 0.834, 1, 1.2, -0.05].map(v => formatFraction(v))).toEqual(['0.0%', '0.4%', '83.4%', '100.0%', '120.0%', '-5.0%'])
    expect(formatFraction(0.834, 0)).toBe('83%')
  })

  it('leaves percentages unscaled however small they are', () => {
    expect([0, 0.4, 1, -0.5, 83.4].map(v => formatPercent(v))).toEqual(['0.0%', '0.4%', '1.0%', '-0.5%', '83.4%'])
  })

  it('reports non-finite values as missing', () => {
    expect([formatFraction(NaN), formatPercent(Infinity)]).toEqual(['N/A', 'N/A'])
  })
})

describe('formatUiValueForLabel', () => {
  it('formats by label, reading accuracy as a percentage', () => {
    expect(formatUiValueForLabel(0.9, 'Accuracy (%)')).toBe('0.9%')
    expect(formatUiValueForLabel(1234.5, 'Score')).toBe('1,235')
    expect(formatUiValueForLabel(0.25, 'Real Avg TTK (s)', 3)).toBe('0.250s')
    expect(formatUiValueForLabel(undefined, 'Score')).toBe('N/A')
  })
})
