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
    expect(history.progress.at(-1)).toEqual({
      name: 'Focus', family: 'focus', qualified: false, familiarization: 40, familiarizationTarget: 40, samples: 11,
    })
    expect(aimRating(ten, '2026-01-06').qualified).toBe(0)
  })

  it('counts distinct families using the active modifier dictionary', () => {
    const runs = [...nine, ...baseline('Peer 0 Gigantic')]
    expect(aimRating(runs, '2026-01-07', []).days[0].rating).toBe(1000)
    const grouped = aimRating(runs, '2026-01-07', ['gigantic'])
    expect(grouped.qualified).toBe(9)
    expect(grouped.days).toHaveLength(0)
    expect(grouped.progress.filter(p => p.family === 'peer 0' && p.qualified)).toHaveLength(2)
  })

  it('shares familiarity only after a completed day and never reclaims prior warmup scores', () => {
    const first = [
      ...plays('Focus Easy', '2026-01-01', 10, 32),
      ...plays('Focus Hard', '2026-01-01', 20, 8),
    ]
    const before = aimRating(first.slice(0, 39), '2026-01-02')
    expect(before.progress.map(p => p.familiarizationTarget)).toEqual([40, 40])
    const next = [
      ...plays('Focus Easy', '2026-01-02', 100),
      ...plays('Focus Hard', '2026-01-02', 200, 24),
      ...plays('Focus Click', '2026-01-02', 300, 24),
    ]
    const { progress } = aimRating([...first, ...next], '2026-01-03')
    expect(progress.find(p => p.name === 'Focus Easy')).toMatchObject({ familiarizationTarget: 32, samples: 8 })
    expect(progress.find(p => p.name === 'Focus Hard')).toMatchObject({ familiarizationTarget: 24, samples: 8 })
    expect(progress.find(p => p.name === 'Focus Click')).toMatchObject({ familiarizationTarget: 40, samples: 0 })
  })

  it('gives a familiar variant its own baseline and uses all 40 scoring votes even with a shorter warmup', () => {
    const adjustment = [
      ...plays('Focus Hard', '2026-01-07', 940, 14, 60),
      ...plays('Focus Hard', '2026-01-07', 800, 10, 200),
    ]
    const training = [8, 9, 10, 11, 12].flatMap(i =>
      plays('Focus Hard', '2026-01-' + String(i).padStart(2, '0'), 800, 8, 200))
    const runs = [...ten, ...adjustment, ...training, ...plays('Focus Hard', '2026-01-13', 900, 8, 100)]
    const { days, progress, qualified } = aimRating(runs, '2026-01-14')
    expect(qualified).toBe(10)
    expect(progress.find(p => p.name === 'Focus Hard')).toMatchObject({ qualified: true, familiarization: 24, samples: 40 })
    expect(days.at(-2)).toEqual({ date: '2026-01-12', rating: 1000, changes: [] })
    expect(days.at(-1)!.changes[0]).toMatchObject({ mode: 'decay', before: 200, name: 'Focus Hard' })
  })

  it('splits a single family share even when variants improve on separate days', () => {
    const both = [...ten, ...baseline('Focus Hard', 50)]
    const gains = [7, 8, 9, 10, 11].flatMap(day =>
      plays('Focus', '2026-01-' + String(day).padStart(2, '0'), 256))
    const sibling = [12, 13, 14, 15, 16].flatMap(day => plays('Focus Hard', '2026-01-' + day, 100))
    const { days } = aimRating([...both, ...gains, ...sibling], '2026-01-17')
    expect(days.find(d => d.date === '2026-01-11')!.rating).toBeCloseTo(1050)
    expect(days.at(-1)!.rating).toBeCloseTo(1100)
  })

  it('preserves family influence through an active sibling and splits it by opening confidence', () => {
    const refresh = [...peers, 'Focus'].flatMap(name =>
      ['2026-02-01', '2026-02-28'].flatMap(d => plays(name, d, 128)))
    // The returning variant has exactly half confidence after 58 idle days.
    const runs = [...ten, ...baseline('Focus Hard'), ...refresh,
      ...plays('Focus Hard', '2026-03-06', 64, 20), ...plays('Focus', '2026-03-06', 256)]
    const { changes } = aimRating(runs, '2026-03-07').days.at(-1)!
    const [returning, active] = ['Focus Hard', 'Focus'].map(name => changes.find(c => c.name === name)!)
    expect(returning.points).toBeCloseTo(100 * Math.log2(returning.after / returning.before) / 3)
    expect(active.points).toBeCloseTo(200 * Math.log2(active.after / active.before) / 3)
  })

  it('ignores familiarization scores and trims two effective runs per tail', () => {
    const baselineDays = dates.flatMap(day => plays('Focus', day, 128, 16))
    const next = plays('Focus', '2026-01-07', 128)
    const runs = [...nine, ...plays('Focus', '2026-01-01', 1, 40), ...baselineDays,
      ...next.map((run, i) => ({ ...run, score: [0, 0, 9999, 9999][i] ?? run.score }))]
    const history = aimRating([...runs].reverse(), '2026-01-09')
    expect(history.qualified).toBe(10)
    expect(history.days[0]).toEqual({ date: '2026-01-06', rating: 1000, changes: [] })
    expect(history.days[1].changes).toEqual([{ name: 'Focus', mode: 'raw', before: 128, after: 128, points: 0 }])
    expect(history.days[2]).toEqual({ date: '2026-01-08', rating: 1000, changes: [] })
  })

  it('uses every eligible score and caps each day at eight effective runs', () => {
    const runs = [...nine, ...plays('Focus', '2026-01-01', 1, 40),
      ...dates.flatMap((day, j) => plays('Focus', day, 100 + j, 16)
        .map((run, i) => i % 2 ? run : { ...run, score: 200 - j }))]
    expect(aimRating(runs, '2026-01-06').progress.find(x => x.name === 'Focus')?.samples).toBe(32)
    const next = plays('Focus', '2026-01-07', 150)
    const change = aimRating([...runs, ...next], '2026-01-08').days[1].changes[0]
    expect(change.before).toBeCloseTo(150)
    expect(change.after).toBeCloseTo(150)
  })

  it('trims fractional runs and rolls a partial day out of the window', () => {
    const next = plays('Focus', '2026-01-07', 128, 10)
      .map((run, i) => ({ ...run, score: [0, 0, 64, 256, 999, 999][i] ?? 128 }))
    const later = dates.map(day => plays('Focus', day.replace('01-0', '01-1'), 128))
    const runs = [...ten, ...next, ...later.slice(0, 4).flat(), later[4][0]]
    const { days } = aimRating(runs, '2026-01-17')
    // Each tail retains 0.4 of its third score. After one more effective run
    // displaces part of the low end, all remaining low scores trim away.
    const old = [1, 2, 3, 4].reduce((sum, age) => sum + 8 * 2 ** (-age / 30), 0)
    expect(days[1].changes[0].after).toBeCloseTo(128 + 0.4 * (128 - 64) / (old + 4))
    const last = days.at(-1)!.changes[0]
    expect(last.after).toBeGreaterThan(last.before)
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
