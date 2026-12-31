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
    expect(aimRating([], '2026-01-06')).toEqual({ qualified: 0, days: [], provisional: [], provisionalQualified: 0, progress: [] })
    const runs = [
      ...nine, ...plays('Focus', '2026-01-01', 100, 43), ...plays('✦ FOCUS', '2026-01-02', 110, 45),
      ...plays('Focus', '2026-01-03', NaN), ...plays('Future', '2026-01-08', 200),
    ]
    const history = aimRating(runs, '2026-01-07')
    expect(history.days).toHaveLength(0)
    expect(history.qualified).toBe(9)
    expect(history.progress).toHaveLength(10)
    expect(history.progress.at(-1)).toEqual({
      name: 'Focus', family: 'focus', qualified: false, recovery: null, familiarization: 40, familiarizationTarget: 40, samples: 11,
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
    expect(returning.family).toBe('focus')
    expect(active.family).toBe('focus')
    expect(returning.familyPoints).toBeCloseTo(1000 * Math.log2(returning.after / returning.before) / 3)
    expect(active.familyPoints).toBeCloseTo(2000 * Math.log2(active.after / active.before) / 3)
    expect(returning.points).toBeCloseTo(100 * Math.log2(returning.after / returning.before) / 3)
    expect(active.points).toBeCloseTo(200 * Math.log2(active.after / active.before) / 3)
  })

  it('reports tomorrow’s recovery after each completed day without counting live runs', () => {
    const half = [...baseline('Focus'), ...plays('Focus', '2026-03-06', 128, 4)]
    expect(aimRating(half, '2026-03-06').progress[0].recovery).toEqual({ confidence: 0.5, runs: 5, idleDays: 58 })
    expect(aimRating(half, '2026-03-07').progress[0].recovery).toEqual({ confidence: 0.9, runs: 1, idleDays: 0 })
    const complete = [...half, ...plays('Focus', '2026-03-07', 128, 1)]
    expect(aimRating(complete, '2026-03-08').progress[0].recovery).toEqual({ confidence: 1, runs: 0, idleDays: 0 })
  })

  it('ignores familiarization scores and trims two effective runs per tail', () => {
    const baselineDays = dates.flatMap(day => plays('Focus', day, 128, 16))
    const next = plays('Focus', '2026-01-07', 128)
    const runs = [...nine, ...plays('Focus', '2026-01-01', 1, 40), ...baselineDays,
      ...next.map((run, i) => ({ ...run, score: [0, 0, 9999, 9999][i] ?? run.score }))]
    const history = aimRating([...runs].reverse(), '2026-01-09')
    expect(history.qualified).toBe(10)
    expect(history.days[0]).toEqual({ date: '2026-01-06', rating: 1000, changes: [] })
    expect(history.days[1].changes).toEqual([{ name: 'Focus', family: 'focus', mode: 'raw', before: 128, after: 128, familyPoints: 0, points: 0 }])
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
    // Old samples retain less influence after a long break than ordinary aging alone.
    expect(first.after).toBeLessThan((64 * 6 + 128 * oldWeight) / (6 + oldWeight))
    expect(first.after).toBeGreaterThan(64)
    const confidence = 2 ** (-31 / 30)
    expect(first.points).toBeCloseTo(1000 * Math.log2(first.after / 128) * confidence / (9 + confidence))
    expect(second.points).toBeCloseTo(100 * Math.log2(second.after / first.after))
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

describe('Provisional Aim Rating', () => {
  const early = ['A', 'B', 'C'].flatMap(name => [
    ...plays(name, '2026-01-01', 1, 5),
    ...plays(name, '2026-01-02', 100),
  ])

  it('requires three families, eight effective runs and two completed training days per variant', () => {
    const burst = ['A', 'B', 'C'].flatMap(name => plays(name, '2026-01-01', 100, 60))
    expect(aimRating(burst, '2026-01-05').provisionalQualified).toBe(0)
    expect(aimRating(early, '2026-01-02').provisional).toEqual([])
    expect(aimRating(early.slice(0, -1), '2026-01-03').provisionalQualified).toBe(2)
    const history = aimRating(early, '2026-01-03')
    expect(history.provisional).toEqual([{ date: '2026-01-02', rating: 1000, changes: [] }])
    expect(history.days).toEqual([])
    expect(history.qualified).toBe(0)
  })

  it('shortens warmup for a familiar family while counting its variants only once', () => {
    const runs = [...early.filter(r => r.name !== 'C'), ...plays('A Hard', '2026-01-02', 1, 3),
      ...plays('A Hard', '2026-01-03', 100), ...plays('A Hard', '2026-01-04', 200)]
    expect(aimRating(runs, '2026-01-04').provisionalQualified).toBe(2)
    const { provisional } = aimRating([...runs, ...early.filter(r => r.name === 'C')], '2026-01-05')
    expect(provisional.at(-1)?.changes[0]).toMatchObject({ name: 'A Hard', before: 100 })
  })

  it('grows the window and weights opening evidence, capping a burst at eight effective runs', () => {
    const runs = [...early, ...plays('A', '2026-01-03', 100, 60),
      ...plays('A', '2026-01-04', 200), ...plays('B', '2026-01-04', 200)]
    const [a, b] = aimRating(runs, '2026-01-05').provisional.at(-1)!.changes
    expect(a.after).toBeLessThan(b.after)
    const olderWeight = 2 ** (-2 / 30)
    expect(b.after).toBeCloseTo((100 * olderWeight + 200) / (olderWeight + 1))
    expect(a.points).toBeCloseTo(500 * Math.log2(a.after / 100))
    expect(b.points).toBeCloseTo(250 * Math.log2(b.after / 100))
  })

  it('uses the available gauntlet evidence without switching units mid-series', () => {
    const timed = early.map(run => run.name === 'A' ? { ...run, score: 800, seconds: 200 } : run)
    const { provisional } = aimRating([...timed, ...plays('A', '2026-01-03', 900, 40)], '2026-01-04')
    expect(provisional[1].changes[0]).toMatchObject({ mode: 'decay', before: 200 })
    expect(provisional[1].rating).toBeGreaterThan(1000)
  })

  it('preserves early gains through the calibration close and keeps strict history independent', () => {
    const runs = ten.map(run => run.name === 'Focus' && run.date >= '2026-01-04' ? { ...run, score: 256 } : run)
    const live = aimRating(runs, '2026-01-06').provisional
    const { provisional, days } = aimRating(runs, '2026-01-09')
    expect(provisional[0].rating).toBeLessThan(1000)
    expect(provisional.at(-1)).toMatchObject({ date: '2026-01-06', rating: 1000 })
    expect(days[0]).toEqual({ date: '2026-01-06', rating: 1000, changes: [] })
    expect(days.at(-1)?.rating).toBe(1000)
    expect(provisional.at(-2)!.rating - provisional[0].rating).toBeCloseTo(live.at(-1)!.rating - 1000)
    expect(provisional.at(-1)!.changes.reduce((sum, change) => sum + change.points, 0))
      .toBeCloseTo(1000 - provisional.at(-2)!.rating)
  })
})

it('replays both calibration tracks with manual grouping and standalone overrides', () => {
  const grouped = aimRating(ten, '2026-01-07', undefined, { focus: 'peer 0' })
  expect(grouped.provisionalQualified).toBe(9)
  expect(grouped.qualified).toBe(9)
  expect(grouped.days).toEqual([])
  const split = aimRating([...nine, ...baseline('Peer 0 Easy')], '2026-01-07', undefined, { 'peer 0': null })
  expect(split.provisionalQualified).toBe(10)
  expect(split.qualified).toBe(10)
  expect(split.days[0].rating).toBe(1000)
})

describe('returning to training', () => {
  const names = [...peers, 'Focus']
  const practice = (date: string, score: number, families = names) =>
    families.flatMap(name => plays(name, date, score))

  it('crosses 80% after 38 full idle days without deducting points or resetting calibration', () => {
    expect(aimRating(nine, '2026-03-01').form).toBeUndefined()
    expect(aimRating(ten, '2026-02-13').form?.status).toBe('calibrated')
    const history = aimRating(ten, '2026-02-14')
    expect(history.form).toMatchObject({ status: 'recalibrating', peak: 1000, recovery: { preBreak: 1000, trainingDays: 0 } })
    expect(history.form?.confidence).toBeCloseTo(0.7937)
    expect(history.days[0].date).toBe('2026-01-06')
    expect(history.days.every(d => d.rating === 1000)).toBe(true)
    expect(aimRating(ten, '2026-03-06').form?.confidence).toBeCloseTo(0.5)
  })

  it('requires three completed training days even if confidence returns in one session', () => {
    const first = [...ten, ...practice('2026-03-06', 110)]
    const second = [...first, ...practice('2026-03-08', 110)]
    const third = [...second, ...practice('2026-03-09', 110)]
    expect(aimRating(first, '2026-03-07').form?.confidence).toBeCloseTo(1)
    expect(aimRating(third, '2026-03-09').form).toMatchObject({
      status: 'recalibrating', recovery: { trainingDays: 2, returnDate: '2026-03-06' },
    })
    const history = aimRating(third, '2026-03-10')
    expect(history.form).toMatchObject({ status: 'calibrated', recovery: { trainingDays: 3, preBreak: 1000 } })
    expect(history.form?.recovery?.low).toBeCloseTo(history.days.at(-1)!.rating)
    expect(history.days.at(-1)!.rating).toBeLessThan(900)
  })

  it('keeps a partial break local and adapts to a sustained change of routine', () => {
    const peersActive = [...ten, ...practice('2026-02-01', 128, peers), ...practice('2026-02-28', 128, peers)]
    expect(aimRating(peersActive, '2026-03-06').form?.status).toBe('calibrated')
    const narrow = Array.from({ length: 60 }, (_, i) =>
      plays('Focus', new Date(Date.UTC(2026, 2, 6 + i)).toISOString().slice(0, 10), 128)).flat()
    const history = [...ten, ...narrow]
    const early = aimRating(history, '2026-03-10')
    expect(early.form?.status).toBe('recalibrating')
    expect(early.form?.recovery?.coverage).toBeLessThan(0.3)
    expect(aimRating(history, '2026-05-05').form?.status).toBe('calibrated')
  })

  it('restores only the original loss when confidence and family shares change during recovery', () => {
    const runs = [...ten, ...practice('2026-03-06', 96, ['Focus']), ...practice('2026-03-07', 96, peers),
      ...practice('2026-03-08', 96), ...practice('2026-03-09', 96)]
    const rebound = [10, 11, 12, 13, 14].flatMap(day => practice('2026-03-' + day, 128))
    const history = aimRating([...runs, ...rebound].reverse(), '2026-03-15')
    expect(history.form?.recovery?.low).toBeLessThan(900)
    expect(history.form?.recovery?.recoveredDate).toBe('2026-03-14')
    expect(history.days.at(-1)!.rating).toBeCloseTo(1000, 8)
    expect(history.days.flatMap(d => d.changes).reduce((sum, c) => sum + c.points, 0)).toBeCloseTo(0, 8)
    const later = aimRating([...runs, ...rebound, ...practice('2026-03-15', 135)], '2026-03-16')
    expect(later.form?.peak).toBeGreaterThan(1000)
    expect(later.form?.peak).toBe(later.days.at(-1)!.rating)
  })
})
