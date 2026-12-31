import { describe, expect, it } from 'vitest'
import { trendSlope, windowDelta } from './metricChange'

describe('windowDelta', () => {
  it('compares the latest plays with the first ones', () => {
    expect(windowDelta([10, 8, 4, 2], 50, 50)).toBe(6)
    expect(windowDelta([10, 8, 4, 2], 25, 50)).toBe(7)
  })
  it('always compares at least one play, and ignores missing values', () => {
    expect(windowDelta([5, 1], 20, 20)).toBe(4)
    expect(windowDelta([10, NaN, 4, 2], 50, 50)).toBe(7)
    expect(windowDelta([], 30, 30)).toBe(0)
  })
})

describe('trendSlope', () => {
  it('is the change per play from oldest to newest', () => {
    expect(trendSlope([7, 5, 3, 1])).toBe(2)
    expect(trendSlope([1, 3, 5, 7])).toBe(-2)
  })
  it('is zero without a trend and counts missing values as zero', () => {
    expect(trendSlope([4])).toBe(0)
    expect(trendSlope([4, 4, 4])).toBe(0)
    expect(trendSlope([4, 2, NaN])).toBe(2)
  })
})
