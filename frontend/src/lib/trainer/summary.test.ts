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
  it('advances to the next sensitivity and excludes extra runs from completion', () => {
    const partial = scenarioSummary(computeTrackedProgress(scenario, plays.slice(0, 2), window))
    expect(partial.current.goal.id).toBe('any')
    expect(partial.qualified).toBe(2)
    const done = scenarioSummary(computeTrackedProgress(scenario, plays, window))
    expect(done.current.goal.id).toBe('strict')
    expect(done.required).toBe(3)
    expect(done.qualified).toBe(3)
  })
})

describe('recentPlot', () => {
  it('clips rank bands to the plotted range and keeps the last rank open ended', () => {
    const ranks = ['Iron', 'Silver', 'Gold'].map(name => ({ name, color: 'gray' }))
    const overlay = { label: 'Example', ranks, thresholds: [0, 10, 20, 30] }
    const runs = [{ ts: 1, score: 30, cm360: null }]
    const { bands, targetY } = recentPlot(runs, 30, overlay)
    expect(bands.map(b => b.name)).toEqual(['Silver', 'Gold'])
    expect(bands[0].top).toBe(targetY)
    expect(bands[0].top + bands[0].height).toBe(150)
    expect(bands[1].height).toBe(targetY)
    expect(recentPlot(runs, 10, overlay).bands[0].top).toBe(75)
  })
  it('places the latest twelve in chronological order without changing the shared history', () => {
    const runs = Array.from({ length: 16 }, (_, ts) => ({ ts, score: ts, cm360: null })).reverse()
    const { points, targetY } = recentPlot(runs, 25)
    expect(points).toHaveLength(12)
    expect(points[0].run.ts).toBe(4)
    expect(points.at(-1)?.run.ts).toBe(15)
    expect(points[0].x).toBeLessThan(points[11].x)
    expect(points[11].y).toBeGreaterThan(targetY!)
    const { ticks } = recentPlot(runs, 25)
    expect(ticks[0]).toEqual({ score: 25, y: targetY })
    expect(ticks.at(-1)).toEqual({ score: 4, y: points[0].y })
    expect(runs[0].ts).toBe(15)
  })
  it('keeps a lone result centered, including when equal to the target, and accepts an empty history', () => {
    const { points, targetY } = recentPlot([{ ts: 1, score: 42, cm360: null }], 42)
    expect(points[0].x).toBe(330)
    expect(points[0].y).toBe(75)
    expect(points[0].y).toBe(targetY)
    expect(recentPlot([], null)).toEqual({ bands: [], points: [], ticks: [], targetY: null })
    expect(recentPlot([points[0].run], 42).ticks).toEqual([{ score: 42, y: 75 }])
  })
})
