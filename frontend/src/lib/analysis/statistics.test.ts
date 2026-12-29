import { describe, expect, it } from 'vitest'
import { binBarThickness, computeHistogramEdges, countInto } from './histogram'
import { linreg, mean, median, percentile, stddev } from './scenario-stats'

describe('summary statistics', () => {
  it('ignores nonfinite values and preserves the input', () => {
    const values = [9, 1, NaN, 5, Infinity]
    expect(mean(values)).toBe(5)
    expect(median(values)).toBe(5)
    expect(stddev(values)).toBeCloseTo(Math.sqrt(32 / 3))
    expect(percentile(values, 0.25)).toBe(3)
    expect(values).toEqual([9, 1, NaN, 5, Infinity])
  })
  it('handles empty, constant, and even-size data', () => {
    expect([mean([]), median([]), stddev([]), percentile([], 0.5)]).toEqual([0, 0, 0, 0])
    expect(median([9, 1, 3, 5])).toBe(4)
    expect(stddev([7, 7, 7])).toBe(0)
    expect(percentile([9, 1], 0)).toBe(1)
    expect(percentile([9, 1], 1)).toBe(9)
  })
  it('fits a line, reports a flat series and handles insufficient samples', () => {
    expect(linreg([0, 1, 2], [2, 5, 8])).toEqual({ a: 2, b: 3, r2: 1 })
    expect(linreg([0, 1, 2], [4, 4, 4])).toEqual({ a: 4, b: 0, r2: 0 })
    expect(linreg([1], [3])).toEqual({ a: 0, b: 0, r2: 0 })
    expect(linreg([1, 1], [2, 4])).toEqual({ a: 3, b: 0, r2: 0 })
  })
})

describe('histograms', () => {
  it('returns empty edges and counts for no finite values', () => {
    const edges = computeHistogramEdges([NaN, Infinity])
    expect(edges).toEqual({ bins: [], min: 0, max: 0, binWidth: 0 })
    expect(countInto(edges, [1])).toEqual([])
  })
  it.each([0, -10, 100])('pads constant values (%s) so every sample is countable', value => {
    const edges = computeHistogramEdges([value, value, value])
    expect(edges.min).toBeLessThan(value)
    expect(edges.max).toBeGreaterThan(value)
    expect(edges.binWidth).toBeGreaterThan(0)
    expect(countInto(edges, [value, value, value]).reduce((a, b) => a + b, 0)).toBe(3)
  })
  it('clamps end points and outliers into shared comparison bins, ignoring invalid values', () => {
    const edges = computeHistogramEdges([0, 1, 2, 3, 4], 2)
    expect(edges.bins).toHaveLength(2)
    expect(countInto(edges, [-100, 0, 1, 2, 3, 4, 100, NaN, Infinity])).toEqual([3, 4])
    expect(countInto(edges, [0, 4])).toEqual([1, 1])
    expect(edges.bins[0].start).toBe(0)
    expect(edges.bins[1].end).toBe(4)
  })
  it('falls back when IQR is zero, respects the bin cap, and preserves input', () => {
    const values = [0, 0, 0, 0, 100]
    const edges = computeHistogramEdges(values, 3)
    expect(edges.bins.length).toBeGreaterThan(0)
    expect(edges.bins.length).toBeLessThanOrEqual(3)
    expect(edges.min).toBe(0)
    expect(edges.max).toBe(100)
    expect(values).toEqual([0, 0, 0, 0, 100])
  })
  it('sizes bars from the axis with a minimum and tolerates missing contexts', () => {
    const thickness = binBarThickness([{ start: 0, end: 2, center: 1 }], 3)
    expect(thickness({ chart: { scales: { x: { getPixelForValue: (x: number) => x * 10 } } }, dataIndex: 0 })).toBe(20)
    expect(thickness({ chart: { scales: { x: { getPixelForValue: () => 0 } } }, dataIndex: 0 })).toBe(3)
    expect(thickness({ chart: { scales: {} }, dataIndex: 0 })).toBeUndefined()
    expect(thickness(null)).toBeUndefined()
  })
})
