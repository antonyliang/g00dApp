import { describe, expect, it } from 'vitest'
import { recentPlot, scenarioSummary } from './summary'
import { computeTrackedProgress, makeGoal } from './tracker'

describe('scenarioSummary', () => {
  const scenario = { name: 'Air', goals: [
    makeGoal('strict', { threshold: 100, required: 2, cm360: 20 }),
    makeGoal('any', { threshold: 90, required: 1 }),
  ] }
  const plays = Array.from({ length: 4 }, (_, ts) => ({ ts, score: 100, cm360: 20 }))
  const window = { from: 0, through: 10 }
  it('offers shared scores only once, in menu order', () => {
    const duplicate = makeGoal('other', { threshold: 100, required: 1, cm360: 30 })
    const result = computeTrackedProgress({ ...scenario, goals: [...scenario.goals, duplicate] }, [], window)
    expect(scenarioSummary(result).targets).toEqual([100, 90])
  })
  it('counts qualifying plays across goals and excludes extra runs from completion', () => {
    const partial = scenarioSummary(computeTrackedProgress(scenario, plays.slice(0, 2), window))
    expect(partial.qualified).toBe(2)
    const done = scenarioSummary(computeTrackedProgress(scenario, plays, window))
    expect(done.required).toBe(3)
    expect(done.qualified).toBe(3)
  })
})

describe('recentPlot', () => {
  it('clips rank bands to the plotted range and keeps the last rank open ended', () => {
    const ranks = ['Iron', 'Silver', 'Gold'].map(name => ({ name, color: 'gray' }))
    const overlay = { ranks, thresholds: [0, 10, 20, 30] }
    const runs = [{ ts: 1, score: 30, cm360: null }]
    const { bands, goalLines } = recentPlot(runs, [30], overlay)
    expect(bands.map(b => b.name)).toEqual(['Silver', 'Gold'])
    expect(bands[0].top).toBe(goalLines[0].y)
    expect(bands[0].top + bands[0].height).toBe(150)
    expect(bands[1].height).toBe(goalLines[0].y)
    expect(recentPlot(runs, [10], overlay).bands[0].top).toBe(75)
  })
  it('places the latest twenty in chronological order without changing the shared history', () => {
    const runs = Array.from({ length: 24 }, (_, ts) => ({ ts, score: ts, cm360: null })).reverse()
    const { points, ticks } = recentPlot(runs, [])
    expect(points).toHaveLength(20)
    expect(points[0].playNumber).toBe(5)
    expect(points.at(-1)?.playNumber).toBe(24)
    expect(points[0].run.ts).toBe(4)
    expect(points.at(-1)?.run.ts).toBe(23)
    expect(points[0].x).toBeLessThan(points[19].x)
    expect(ticks.at(-1)).toEqual({ score: 4, y: points[0].y })
    expect(runs[0].ts).toBe(23)
  })
  it('scales the plot to include goals below, within and above the runs', () => {
    const runs = [90, 100].map((score, ts) => ({ ts, score, cm360: null }))
    const { points, goalLines, ticks } = recentPlot(runs, [80, 90, 120])
    expect(goalLines[0]).toEqual(ticks.at(-1))
    expect(goalLines[1]).toEqual({ score: 90, y: points[0].y })
    expect(goalLines[2]).toEqual(ticks[0])
    expect(goalLines[0].y).toBeGreaterThan(points[0].y)
    expect(goalLines[2].y).toBeLessThan(points[1].y)
  })
  it('keeps a lone result centered, including when equal to the target, and accepts an empty history', () => {
    const { points, goalLines, ticks } = recentPlot([{ ts: 1, score: 42, cm360: null }], [42])
    expect(points[0].playNumber).toBe(1)
    expect(points[0].x).toBe(330)
    expect(points[0].y).toBe(75)
    expect(points[0].y).toBe(goalLines[0].y)
    expect(recentPlot([], [])).toEqual({ bands: [], points: [], ticks: [], goalLines: [] })
    expect(ticks).toEqual([{ score: 42, y: 75 }])
  })
})
