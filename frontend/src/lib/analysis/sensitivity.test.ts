import { describe, expect, it } from 'vitest'
import { buildSensitivitySeries, sensitivityChartKey, sensitivityPointColors } from './sensitivity'
import { NOW, run } from './testFixtures'

const point = (score: number, cm: unknown, extra = {}) => run(score, NOW, 'A', { 'cm/360': cm, ...extra })

describe('sensitivity view model', () => {
  it('sorts by sensitivity while retaining original recency and stable ties without mutation', () => {
    const input = [point(90, 40), point(80, 20), point(70, 40)]
    const before = structuredClone(input)
    const model = buildSensitivitySeries(input, 'A', 'score')
    expect(model.points).toEqual([
      { x: 20, y: 80, i: 1 },
      { x: 40, y: 90, i: 0 },
      { x: 40, y: 70, i: 2 },
    ])
    expect(model.counts).toEqual([{ cm360: 20, count: 1 }, { cm360: 40, count: 2 }])
    expect([model.rawXMin, model.rawXMax]).toEqual([20, 40])
    expect(input).toEqual(before)
  })

  it('groups at display precision while preserving raw scatter positions', () => {
    const items = [point(10, 10.0749), point(20, 10.075), point(30, 10.08), point(40, 90), point(50, '10.079')]
    const model = buildSensitivitySeries(items, 'A', 'score')
    expect(model.counts).toEqual([
      { cm360: 10.07, count: 1 },
      { cm360: 10.08, count: 3 },
      { cm360: 90, count: 1 },
    ])
    expect(model.points.map(({ x }) => x)).toEqual([10.0749, 10.075, 10.079, 10.08, 90])
  })

  it('counts valid sensitivities independently of the selected metric', () => {
    const items = [
      point(NaN, 20, { Accuracy: 0.6, 'Real Avg TTK': undefined }),
      point(10, 20), point(1, 0), point(1, -1), point(1, Infinity), point(1, undefined),
      run(999, NOW, 'B', { 'cm/360': 20 }), point(3, '30', { Accuracy: ' ', 'Real Avg TTK': null }),
    ]
    const score = buildSensitivitySeries(items, 'A', 'score')
    const accuracy = buildSensitivitySeries(items, 'A', 'acc')
    const ttk = buildSensitivitySeries(items, 'A', 'ttk')
    expect(score.points).toEqual([{ x: 20, y: 10, i: 0 }, { x: 30, y: 3, i: 1 }])
    expect(accuracy.points).toHaveLength(2)
    expect(ttk.points).toHaveLength(1)
    expect(score.counts).toEqual([{ cm360: 20, count: 2 }, { cm360: 30, count: 1 }])
    expect(accuracy.counts).toEqual(score.counts)
    expect(ttk.counts).toEqual(score.counts)
    expect(buildSensitivitySeries([], 'A', 'ttk')).toEqual({ points: [], counts: [], rawXMin: 0, rawXMax: 0 })
  })
  it('scales accuracy once and retains TTK units, excluding missing selected metrics', () => {
    const items = [point(50, 20, { Accuracy: 0.9, 'Real Avg TTK': 0.15 }), point(60, 30, { Accuracy: undefined, 'Real Avg TTK': undefined })]
    expect(buildSensitivitySeries(items, 'A', 'acc').points.map(p => p.y)).toEqual([90])
    expect(buildSensitivitySeries(items, 'A', 'ttk').points.map(p => p.y)).toEqual([0.15])
  })
  it('distinguishes changed values, reordered recency and equal-sum/sub-integer key collisions', () => {
    const first = buildSensitivitySeries([point(10, 20), point(20, 30)], 'A', 'score')
    const equalSum = buildSensitivitySeries([point(11, 20), point(19, 30)], 'A', 'score')
    const fractional = buildSensitivitySeries([point(10.01, 20), point(20, 30)], 'A', 'score')
    const reordered = buildSensitivitySeries([point(20, 30), point(10, 20)], 'A', 'score')
    const keys = [first, equalSum, fractional, reordered].map(series => sensitivityChartKey('A', 'score', series))
    expect(new Set(keys).size).toBe(4)
    expect(sensitivityChartKey('A', 'score', first)).toBe(sensitivityChartKey('A', 'score', structuredClone(first)))
    expect(sensitivityChartKey('B', 'score', first)).not.toBe(keys[0])
    expect(sensitivityChartKey('A', 'ttk', first)).not.toBe(keys[0])
  })

  it('updates chart identity when a new play changes only the count', () => {
    const input = [point(10, 20)]
    const first = buildSensitivitySeries(input, 'A', 'score')
    const second = buildSensitivitySeries([point(NaN, 20), ...input], 'A', 'score')
    expect(second.points).toEqual(first.points)
    expect(second.counts).toEqual([{ cm360: 20, count: 2 }])
    expect(sensitivityChartKey('A', 'score', second)).not.toBe(sensitivityChartKey('A', 'score', first))
  })
  it('maps newest and oldest colors consistently for singleton, midpoint and clamped recency', () => {
    const newest = [200, 100, 0] as const
    const oldest = [0, 0, 100] as const
    expect(sensitivityPointColors(0, 2, newest, oldest)).toEqual({ fill: 'rgba(200, 100, 0, 0.8)', border: 'rgba(200, 100, 0, 0.95)' })
    expect(sensitivityPointColors(2, 2, newest, oldest).border).toBe('rgba(0, 0, 100, 0.7)')
    expect(sensitivityPointColors(1, 2, newest, oldest).fill).toContain('rgba(100, 50, 50,')
    expect(sensitivityPointColors(0, 0, newest, oldest)).toEqual(sensitivityPointColors(-1, 2, newest, oldest))
    expect(sensitivityPointColors(9, 2, newest, oldest)).toEqual(sensitivityPointColors(2, 2, newest, oldest))
  })
})
