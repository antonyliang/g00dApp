import type { ScenarioTraining, TrainingDay } from '../../types/ipc'

const DAY_MS = 86_400_000
const DAYS_PER_WEEK = 7
const DAYS_PER_MONTH = 365.25 / 12

/** Time per period, over every period elapsed and over only those with a run. */
export interface PeriodAverage {
  calendar: number
  active: number
}

export interface TrainingSummary {
  totalSeconds: number
  totalRuns: number
  averageRunSeconds: number
  perDay: PeriodAverage
  perWeek: PeriodAverage
  perMonth: PeriodAverage
  firstDate: string
  activeDays: number
  /** Days from the first to the last run, inclusive. */
  calendarDays: number
  longestStreak: number
  /** Consecutive days up to today, or up to yesterday while today has no run yet. */
  currentStreak: number
  busiestDay: TrainingDay
}

export interface TrainingWeek {
  /** The Monday the week starts on, YYYY-MM-DD. */
  start: string
  activeDays: number
  runs: number
  seconds: number
}

export type ScenarioSortKey = 'name' | 'runs' | 'seconds' | 'avgScore' | 'bestScore'
export type ScenarioSort = { key: ScenarioSortKey; descending: boolean }

/** YYYY-MM-DD of a moment in the local timezone, matching TrainingDay.date. */
export function localDateKey(timestampMs: number): string {
  const d = new Date(timestampMs)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

// Dates are compared as whole-day numbers in UTC so daylight saving changes, which
// make some local days 23 or 25 hours long, cannot shift them.
export const dayNumber = (date: string): number => Date.parse(`${date}T00:00:00Z`) / DAY_MS
export const dateOfDayNumber = (day: number): string => new Date(day * DAY_MS).toISOString().slice(0, 10)
// Day 0 (1970-01-01) was a Thursday, three days after a Monday.
const weekNumber = (date: string): number => Math.floor((dayNumber(date) + 3) / DAYS_PER_WEEK)
const mondayOfWeek = (week: number): string => dateOfDayNumber(week * DAYS_PER_WEEK - 3)

const sumOf = <T>(items: readonly T[], value: (item: T) => number): number =>
  items.reduce((total, item) => total + value(item), 0)

/** The streak length as of each day, given ascending unique day numbers. */
function streakLengths(days: readonly number[]): number[] {
  const lengths: number[] = []
  for (const [i, day] of days.entries()) {
    lengths.push(i > 0 && day - days[i - 1] === 1 ? lengths[i - 1] + 1 : 1)
  }
  return lengths
}

/** Lifetime totals from oldest-first days, or null before the first run. */
export function summarizeTraining(days: readonly TrainingDay[], today: string): TrainingSummary | null {
  if (days.length === 0) return null
  const totalSeconds = sumOf(days, d => d.seconds)
  const totalRuns = sumOf(days, d => d.runs)
  const dayNumbers = days.map(d => dayNumber(d.date))
  const lastDay = dayNumbers[dayNumbers.length - 1]
  const calendarDays = lastDay - dayNumbers[0] + 1
  const streaks = streakLengths(dayNumbers)

  // A history shorter than one period counts as one, so a first day of training
  // is not extrapolated into a month.
  const average = (daysPerPeriod: number, activePeriods: number): PeriodAverage => ({
    calendar: totalSeconds / Math.max(1, calendarDays / daysPerPeriod),
    active: totalSeconds / activePeriods,
  })

  return {
    totalSeconds,
    totalRuns,
    averageRunSeconds: totalSeconds / totalRuns,
    perDay: average(1, days.length),
    perWeek: average(DAYS_PER_WEEK, new Set(days.map(d => weekNumber(d.date))).size),
    perMonth: average(DAYS_PER_MONTH, new Set(days.map(d => d.date.slice(0, 7))).size),
    firstDate: days[0].date,
    activeDays: days.length,
    calendarDays,
    longestStreak: Math.max(...streaks),
    currentStreak: dayNumber(today) - lastDay <= 1 ? streaks[streaks.length - 1] : 0,
    busiestDay: days.reduce((best, d) => (d.seconds > best.seconds ? d : best)),
  }
}

/** The last `count` Monday-based weeks up to today's, oldest first, including empty ones. */
export function recentWeeks(days: readonly TrainingDay[], today: string, count: number): TrainingWeek[] {
  const firstWeek = weekNumber(today) - count + 1
  return Array.from({ length: count }, (_, i) => {
    const inWeek = days.filter(d => weekNumber(d.date) === firstWeek + i)
    return {
      start: mondayOfWeek(firstWeek + i),
      activeDays: inWeek.length,
      runs: sumOf(inWeek, d => d.runs),
      seconds: sumOf(inWeek, d => d.seconds),
    }
  })
}

/** Scenarios whose name contains the query, sorted. Missing scores always sort last. */
export function selectScenarios(scenarios: readonly ScenarioTraining[], query: string, sort: ScenarioSort): ScenarioTraining[] {
  const needle = query.trim().toLowerCase()
  const direction = sort.descending ? -1 : 1
  const compare = (a: ScenarioTraining, b: ScenarioTraining): number => {
    const byName = a.name.localeCompare(b.name)
    if (sort.key === 'name') return direction * byName
    const x = a[sort.key]
    const y = b[sort.key]
    if (x == null || y == null) return Number(x == null) - Number(y == null) || byName
    return direction * (x - y) || byName
  }
  return scenarios.filter(s => s.name.toLowerCase().includes(needle)).sort(compare)
}
