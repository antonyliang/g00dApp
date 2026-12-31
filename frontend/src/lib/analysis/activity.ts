import type { Session } from '../../types/domain'
import { dateOfDayNumber, dayNumber, localDateKey } from './training'

/** Playtime on the session's day, and consecutive days with a run up to and including it. */
export function calculateDailyActivity(current: Session | null, sessions: readonly Session[]): { playtimeMs: number; streak: number } {
  if (!current) return { playtimeMs: 0, streak: 0 }
  const today = localDateKey(Date.parse(current.start))
  const runs = sessions.flatMap(session => session.items).map(({ stats }) => ({
    date: localDateKey(Date.parse(stats['Date Played'])),
    seconds: Number(stats['Duration']),
  }))
  const seconds = runs.filter(run => run.date === today && Number.isFinite(run.seconds))
    .reduce((sum, run) => sum + run.seconds, 0)

  const activeDays = new Set(runs.map(run => run.date))
  let streak = 0
  while (activeDays.has(dateOfDayNumber(dayNumber(today) - streak))) streak++
  return { playtimeMs: seconds * 1000, streak }
}
