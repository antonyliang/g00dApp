import { describe, expect, it } from 'vitest'
import { calculateDailyActivity } from './activity'
import { run } from './testFixtures'
import type { Session } from '../../types/domain'

// Local times, so each run falls on the intended day in any timezone.
const at = (month: number, day: number, hour = 12) => new Date(2026, month - 1, day, hour).getTime()
const sessionAt = (timestamp: number, stats: Record<string, unknown> = {}): Session => ({
  id: `session-${timestamp}`, start: new Date(timestamp).toISOString(), end: new Date(timestamp).toISOString(),
  items: [run(100, timestamp, 'A', stats)],
})
const streakOf = (...timestamps: number[]) => {
  const sessions = timestamps.map(timestamp => sessionAt(timestamp))
  return calculateDailyActivity(sessions[0], sessions).streak
}

describe('calculateDailyActivity', () => {
  it('is zero without a session', () => {
    expect(calculateDailyActivity(null, [])).toEqual({ playtimeMs: 0, streak: 0 })
    expect(calculateDailyActivity(null, [sessionAt(at(3, 4))])).toEqual({ playtimeMs: 0, streak: 0 })
  })

  it('counts consecutive days back from the session and stops at a gap', () => {
    expect(streakOf(at(3, 4))).toBe(1)
    expect(streakOf(at(3, 4), at(3, 3), at(3, 2))).toBe(3)
    expect(streakOf(at(3, 4), at(3, 3), at(3, 1), at(2, 28))).toBe(2)
    expect(streakOf(at(3, 4), at(3, 2))).toBe(1)
  })

  it('counts a day once and ignores days after the session', () => {
    expect(streakOf(at(3, 4, 20), at(3, 4, 9), at(3, 3))).toBe(2)
    expect(streakOf(at(3, 4), at(3, 5), at(3, 3))).toBe(2)
  })

  it('crosses month ends', () => {
    expect(streakOf(at(3, 1), at(2, 28), at(2, 27))).toBe(3)
  })

  // US clocks change on 8 March and 1 November 2026, EU clocks on 29 March and
  // 25 October. Runs near midnight are the ones that 23 and 25 hour days could shift.
  it.each([['March', 3, 6], ['late March', 3, 27], ['October', 10, 23], ['November', 10, 30]])(
    'crosses clock changes in %s', (_, month, firstDay) => {
      const days = Array.from({ length: 5 }, (_, i) => firstDay + i)
      expect(streakOf(...days.map(day => at(month, day, 23)).reverse())).toBe(5)
      expect(streakOf(...days.map(day => at(month, day, 0)).reverse())).toBe(5)
    })

  it('adds up the durations of the session day, skipping unusable ones', () => {
    const sessions = [
      sessionAt(at(3, 4, 20), { Duration: 60 }), sessionAt(at(3, 4, 9), { Duration: '31.5' }),
      sessionAt(at(3, 4, 8), { Duration: undefined }), sessionAt(at(3, 3), { Duration: 600 }),
    ]
    expect(calculateDailyActivity(sessions[0], sessions).playtimeMs).toBe(91_500)
  })
})
