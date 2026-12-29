import { describe, expect, it } from 'vitest'
import type { ScenarioTraining, TrainingDay } from '../../types/ipc'
import { localDateKey, recentWeeks, selectScenarios, summarizeTraining, type ScenarioSort } from './training'

const day = (date: string, seconds = 60, runs = 1): TrainingDay => ({ date, seconds, runs })

describe('localDateKey', () => {
  it('uses the local calendar day and pads it', () => {
    expect(localDateKey(new Date(2026, 0, 5, 0, 1).getTime())).toBe('2026-01-05')
    expect(localDateKey(new Date(2026, 0, 5, 23, 59).getTime())).toBe('2026-01-05')
  })
})

describe('summarizeTraining', () => {
  it('has no summary before the first run', () => {
    expect(summarizeTraining([], '2026-01-01')).toBeNull()
  })

  it('totals time and averages it over elapsed and over played periods', () => {
    // 28 days, Thu 1 Jan to Wed 28 Jan: 4 weeks elapsed, 3 played in, 1 month.
    const summary = summarizeTraining(
      [day('2026-01-01', 3600, 40), day('2026-01-02', 1800, 20), day('2026-01-14', 600, 10), day('2026-01-28', 2400, 30)],
      '2026-03-01',
    )
    expect(summary).toMatchObject({
      totalSeconds: 8400,
      today: { date: '2026-03-01', runs: 0, seconds: 0 },
      perDay: { calendar: 300, active: 2100 },
      perWeek: { calendar: 2100, active: 2800 },
      perMonth: { calendar: 8400, active: 8400 },
      firstDate: '2026-01-01',
      activeDays: 4,
      calendarDays: 28,
      busiestDay: { date: '2026-01-01' },
    })
  })

  it('averages a full year over its twelve months', () => {
    const summary = summarizeTraining([day('2025-01-01', 6000), day('2025-12-31', 6000)], '2026-01-01')
    expect(summary!.perMonth.calendar).toBeCloseTo(1000, -1)
    expect(summary!.perMonth.active).toBe(6000)
  })

  it('does not extrapolate a first day into a week or month', () => {
    const summary = summarizeTraining([day('2026-01-01', 900)], '2026-01-01')!
    expect([summary.perDay, summary.perWeek, summary.perMonth]).toEqual(Array(3).fill({ calendar: 900, active: 900 }))
  })

  it('counts streaks across month ends and daylight saving changes', () => {
    const days = ['2026-02-28', '2026-03-01', '2026-03-07', '2026-03-08', '2026-03-09', '2026-03-10'].map(d => day(d))
    const streaks = (today: string) => {
      const { longestStreak, currentStreak } = summarizeTraining(days.slice(0, -1), today)!
      return [longestStreak, currentStreak]
    }
    expect(summarizeTraining(days, '2026-03-10')).toMatchObject({ longestStreak: 4, currentStreak: 4 })
    expect(streaks('2026-03-10')).toEqual([3, 3]) // not played yet today
    expect(streaks('2026-03-11')).toEqual([3, 0])
  })
})

describe('recentWeeks', () => {
  it('groups Monday to Sunday, keeps empty weeks and ignores older days', () => {
    // 2026-01-04 is a Sunday, 2026-01-05 a Monday.
    const days = [day('2025-12-21', 999), day('2025-12-29', 10, 1), day('2026-01-04', 20, 2), day('2026-01-12', 5, 3)]
    expect(recentWeeks(days, '2026-01-14', 3)).toEqual([
      { start: '2025-12-29', activeDays: 2, runs: 3, seconds: 30 },
      { start: '2026-01-05', activeDays: 0, runs: 0, seconds: 0 },
      { start: '2026-01-12', activeDays: 1, runs: 3, seconds: 5 },
    ])
  })
})

describe('selectScenarios', () => {
  const scenarios: ScenarioTraining[] = [
    { name: 'Beta', runs: 2, seconds: 100, avgScore: 5, bestScore: 6 },
    { name: 'alpha', runs: 2, seconds: 300 },
    { name: 'Gamma Track', runs: 9, seconds: 200, avgScore: 1, bestScore: 50 },
  ]
  const names = (query: string, sort: ScenarioSort) => selectScenarios(scenarios, query, sort).map(s => s.name)

  it('sorts either way and breaks ties by name', () => {
    expect(names('', { key: 'seconds', descending: true })).toEqual(['alpha', 'Gamma Track', 'Beta'])
    expect(names('', { key: 'runs', descending: false })).toEqual(['alpha', 'Beta', 'Gamma Track'])
    expect(names('', { key: 'name', descending: true })).toEqual(['Gamma Track', 'Beta', 'alpha'])
  })

  it('keeps scenarios without a score last in both directions', () => {
    expect(names('', { key: 'avgScore', descending: true })).toEqual(['Beta', 'Gamma Track', 'alpha'])
    expect(names('', { key: 'avgScore', descending: false })).toEqual(['Gamma Track', 'Beta', 'alpha'])
  })

  it('filters by name, ignoring case and surrounding spaces', () => {
    expect(names(' TRACK ', { key: 'seconds', descending: true })).toEqual(['Gamma Track'])
  })
})
