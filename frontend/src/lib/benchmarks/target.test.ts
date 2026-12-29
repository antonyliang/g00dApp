import { describe, expect, it } from 'vitest'
import { computeTarget, parseTargetMode } from './target'

describe('computeTarget', () => {
  it('raw scoring is high_score × threshold', () => {
    expect(computeTarget('raw', 1000, 0.95)).toBe(950)
  })

  it('decay scoring at 95% matches the canonical 1.05*max_score - 50', () => {
    // (2 - 0.95) * 1000 - 1000 * (1 - 0.95) = 1.05*1000 - 50 = 1000
    expect(computeTarget('decay', 1000, 0.95)).toBe(1000)
  })

  it('decay scoring at 90% = 1.1*max_score - 100', () => {
    expect(computeTarget('decay', 1000, 0.9)).toBeCloseTo(1000, 6)
  })

  it('raw and decay agree when threshold is 1', () => {
    expect(computeTarget('raw', 1234, 1)).toBe(1234)
    expect(computeTarget('decay', 1234, 1)).toBe(1234)
  })
})

describe('parseTargetMode', () => {
  it('maps "decay" to decay', () => {
    expect(parseTargetMode('decay')).toBe('decay')
  })

  it('maps "raw" to raw', () => {
    expect(parseTargetMode('raw')).toBe('raw')
  })

  it('defaults empty / absent to raw', () => {
    expect(parseTargetMode('')).toBe('raw')
    expect(parseTargetMode(undefined)).toBe('raw')
    expect(parseTargetMode(null)).toBe('raw')
  })

  it('treats a legacy freeform formula as raw', () => {
    expect(parseTargetMode('1.05 * max_score - 50')).toBe('raw')
  })
})
