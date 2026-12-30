import { describe, expect, it } from 'vitest'
import { aimRating, type RatingRun } from './aimRating'

function plays(name: string, date: string, score: number, count = 8, seconds = 60): RatingRun[] {
  return Array.from({ length: count }, (_, i) => ({
    name, date: date + ' 11:' + String(i).padStart(2, '0') + ':00', score, seconds,
  }))
}

const dates = ['2026-01-02', '2026-01-03', '2026-01-04', '2026-01-05', '2026-01-06']
function baseline(name: string, score = 128, seconds = 60): RatingRun[] {
  return [...plays(name, '2026-01-01', score, 40, seconds), ...dates.flatMap(date => plays(name, date, score))]
}

const peers = Array.from({ length: 9 }, (_, i) => 'Peer ' + i)
const nine = peers.flatMap(name => baseline(name))
const ten = [...nine, ...baseline('Focus')]

describe('Aim Rating', () => {
  it('waits for ten valid baselines, excluding unfinished days and unreadable records', () => {
    expect(aimRating([], '2026-01-06')).toEqual({ qualified: 0, days: [], progress: [] })
    const runs = [
      ...nine, ...plays('Focus', '2026-01-01', 100, 43), ...plays('✦ FOCUS', '2026-01-02', 110, 45),
      ...plays('Focus', '2026-01-03', NaN), ...plays('Future', '2026-01-08', 200),
    ]
    const history = aimRating(runs, '2026-01-07')
    expect(history.days).toHaveLength(0)
    expect(history.qualified).toBe(9)
    expect(history.progress).toHaveLength(10)
    expect(history.progress.at(-1)).toEqual({ name: 'Focus', familiarization: 40, samples: 11 })
    expect(aimRating(ten, '2026-01-06').qualified).toBe(0)
  })

  it('samples the middle of eight buckets, ignores familiarization scores and trims two scores per tail', () => {
    const baselineDays = dates.flatMap(day => plays('Focus', day, 128, 16)
      .map((run, i) => i % 2 ? run : { ...run, score: 2 }))
    const next = plays('Focus', '2026-01-07', 128)
    const runs = [...nine, ...plays('Focus', '2026-01-01', 1, 40), ...baselineDays,
      ...next.map((run, i) => ({ ...run, score: [0, 0, 9999, 9999][i] ?? run.score }))]
    const history = aimRating([...runs].reverse(), '2026-01-09')
    expect(history.qualified).toBe(10)
    expect(history.days[0]).toEqual({ date: '2026-01-06', rating: 1000, changes: [] })
    expect(history.days[1].changes).toEqual([{ name: 'Focus', mode: 'raw', before: 128, after: 128, points: 0 }])
    expect(history.days[2]).toEqual({ date: '2026-01-08', rating: 1000, changes: [] })
  })

  it('credits proportional improvement across the whole qualified set and adds new baselines neutrally', () => {
    const next = [7, 8, 9, 10, 11].flatMap(i => plays('Focus', '2026-01-' + String(i).padStart(2, '0'), 256))
    const late = baseline('Late').map(run => ({ ...run, date: run.date.replace('2026-01-06', '2026-01-11') }))
    const { days, qualified } = aimRating([...ten, ...next, ...late], '2026-01-12')
    expect(qualified).toBe(11)
    expect(days.at(-1)!.rating).toBeCloseTo(1100)
    expect(days.flatMap(day => day.changes)).toHaveLength(5)
    expect(days.flatMap(day => day.changes).reduce((total, change) => total + change.points, 0)).toBeCloseTo(100)
  })

  it('uses inverse time only for gauntlets established by a majority of unambiguous familiarization runs', () => {
    const gauntlet = baseline('Timed', 800, 200)
    const tie = baseline('Tie', 800, 200).map((run, i) => i < 20 ? { ...run, score: 940, seconds: 60 } : run)
    const next = [7, 8, 9, 10, 11].flatMap(i => ['Timed', 'Tie'].flatMap(name =>
      plays(name, '2026-01-' + String(i).padStart(2, '0'), 900, 8, 100)))
    const { days } = aimRating([...nine, ...gauntlet, ...tie, ...next], '2026-01-12')
    expect(days[1].changes.find(c => c.name === 'Timed')!.before).toBeCloseTo(200)
    const last = days.at(-1)!.changes
    expect(last.find(c => c.name === 'Timed')!.after).toBeCloseTo(100)
    expect(last.find(c => c.name === 'Tie')!.mode).toBe('raw')
    expect(days.at(-1)!.rating).toBeCloseTo(1000 + (1000 + 1000 * Math.log2(900 / 800)) / 11)
  })

  it('age-weights scores without dropping any day, and gradually restores influence after a pause', () => {
    // Keep peers active. At the March 7 open, Focus has 59 idle days (28 grace + 31 decay).
    const refresh = peers.flatMap(name => ['2026-02-01', '2026-02-28'].flatMap(d => plays(name, d, 128)))
    const { days } = aimRating([...ten, ...refresh, ...plays('Focus', '2026-03-07', 64, 8),
      ...plays('Focus', '2026-03-08', 64, 20), ...plays('Focus', '2026-03-09', 64)], '2026-03-10')
    const [first, second, third] = days.slice(-3).map(day => day.changes[0])
    expect(days.at(-4)!.rating).toBe(1000)
    // Six low scores remain. Thirty older ones remain (the last two high ties trim away).
    const oldWeight = 8 * (2 ** (-63 / 30) + 2 ** (-62 / 30) + 2 ** (-61 / 30)) + 6 * 2 ** (-60 / 30)
    expect(first.after).toBeCloseTo((64 * 6 + 128 * oldWeight) / (6 + oldWeight))
    const confidence = 2 ** (-31 / 30)
    expect(first.points).toBeCloseTo(1000 * Math.log2(first.after / 128) * confidence / (9 + confidence))
    expect(second.points).toBeCloseTo(1000 * Math.log2(second.after / first.after) * (confidence + 0.4) / (9.4 + confidence))
    expect(third.points).toBeCloseTo(100 * Math.log2(third.after / second.after))
  })

  it('does not let a zero average corrupt the rating or displace a valid estimate', () => {
    const zeros = [7, 8, 9, 10, 11].flatMap(i => plays('Focus', '2026-01-' + String(i).padStart(2, '0'), 0))
    const { days } = aimRating([...ten, ...zeros, ...plays('Focus', '2026-01-12', 128)], '2026-01-13')
    expect(days.at(-2)!.changes).toHaveLength(0)
    expect(days.at(-1)!.changes[0].before).toEqual(days.at(-3)!.changes[0].after)
    expect(days.every(day => Number.isFinite(day.rating))).toBe(true)
  })
})
