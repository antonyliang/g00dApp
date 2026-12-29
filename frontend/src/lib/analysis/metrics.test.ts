import { describe, expect, it } from 'vitest'
import { buildChartSeries, computeSessionAverages, groupByScenario, playsPerDay } from './metrics'
import { NOW, run, session } from './testFixtures'

describe('metric series', () => {
  it('groups scenarios while retaining newest-first runs and converting accuracy once', () => {
    const items = [run(30), run(90, NOW, 'B'), run(10)]
    const before = structuredClone(items)
    expect(groupByScenario(items).get('A')).toEqual({ score: [30, 10], acc: [80, 80], ttk: [0.2, 0.2] })
    expect(Array.from(groupByScenario(items).keys())).toEqual(['A', 'B'])
    expect(items).toEqual(before)
  })
  it('preserves the existing zero-fill policy for invalid and missing metrics', () => {
    expect(groupByScenario([run(NaN, NOW, 'A', { Accuracy: 'bad', 'Real Avg TTK': undefined })]).get('A'))
      .toEqual({ score: [0], acc: [0], ttk: [0] })
  })
  it('averages only the selected scenario within each session', () => {
    const first = session([30, 10]); first.items.push(run(999, NOW, 'B'))
    expect(computeSessionAverages([first, session([7], NOW, 'B'), session([5])], 'A'))
      .toEqual({ score: [20, 5], acc: [80, 80], ttk: [0.2, 0.2] })
    expect(computeSessionAverages([], 'A')).toEqual({ score: [], acc: [], ttk: [] })
  })
  it('pairs chronological run numbers with oldest-to-newest values without mutation', () => {
    const input = { score: [300, 200, 100], acc: [90, 80, 70], ttk: [0.1, 0.2, 0.3] }
    expect(buildChartSeries(input)).toEqual({ labels: ['#1', '#2', '#3'], score: [100, 200, 300], acc: [70, 80, 90], ttk: [0.3, 0.2, 0.1] })
    expect(input.score).toEqual([300, 200, 100])
    expect(buildChartSeries({ score: [], acc: [], ttk: [] }).labels).toEqual([])
    expect(buildChartSeries({ score: [9], acc: [80], ttk: [0.2] }).labels).toEqual(['#1'])
  })
})

describe('playsPerDay', () => {
  it('includes both calendar boundaries and excludes other scenarios, invalid dates, and outside days', () => {
    const now = new Date(2026, 0, 2, 12).getTime()
    const date = (day: number) => new Date(2026, 0, day, 12).getTime()
    const items = [run(1, date(0)), run(1, date(1)), run(1, date(2)), run(1, date(3)), run(1, date(1), 'B'), run(1, now, 'A', { 'Date Played': 'invalid' })]
    expect(playsPerDay(items, 'A', 3, now)).toEqual({ labels: ['12/31', '1/1', '1/2'], counts: [1, 1, 1] })
  })
  it.each([0, -1, NaN, Infinity])('rejects unusable day counts %s', days => {
    expect(playsPerDay([], 'A', days, NOW)).toEqual({ labels: [], counts: [] })
  })
  it('returns no dates for an invalid reference instant', () => {
    expect(playsPerDay([], 'A', 3, NaN)).toEqual({ labels: [], counts: [] })
  })
  // Run this file with TZ=America/New_York to exercise 23/25-hour local days.
  it.each([
    [2026, 2, 9, ['3/5', '3/6', '3/7', '3/8', '3/9']],
    [2026, 10, 2, ['10/29', '10/30', '10/31', '11/1', '11/2']],
  ])('keeps local calendar labels and counts aligned across DST (%i/%i/%i)', (year, month, day, labels) => {
    const now = new Date(year as number, month as number, day as number, 12)
    const dates = Array.from({ length: 5 }, (_, i) => new Date(year as number, month as number, (day as number) - 4 + i, 12))
    expect(playsPerDay(dates.map(date => run(1, date.getTime())), 'A', 5, now.getTime()))
      .toEqual({ labels, counts: [1, 1, 1, 1, 1] })
  })
})
