import { describe, expect, it } from 'vitest'
import { performanceSignals } from './performanceSignals'

const today = 100
const steady = Array<number>(10).fill(100)
const baseline = [steady, steady, steady]

function signals(...sessions: number[][]) {
  return performanceSignals(sessions.map((scores, i) => ({
    day: today - sessions.length + i + 1, scores: scores.map(x => Math.log(x)),
  })), today)
}

describe('rolling performance signals', () => {
  it('detects a dip before six training days and clears it on recovery', () => {
    const dip = Array(10).fill(94)
    expect(signals(...baseline, dip)).toMatchObject([{
      category: 'underperforming', evidence: expect.stringContaining('-6.0%'),
    }])
    expect(signals(...baseline, dip, steady)).toEqual([])
    expect(signals(...baseline, [60])).toEqual([])
    expect(signals([...steady, ...steady, ...dip])).toEqual([])
  })

  it('interprets shorter gauntlet times as improvement', () => {
    const history = [steady, steady, Array(10).fill(90)].map((times, i) => ({
      day: today - 2 + i, scores: times.map(time => -Math.log(time)),
    }))
    expect(performanceSignals(history, today)).toMatchObject([{
      category: 'consolidate', evidence: expect.stringContaining('+11.1%'),
    }])
  })

  it('gives sparse improvements less weight and stronger ones more opportunity', () => {
    const [early] = signals(Array(12).fill(100), [104, 104, 104], [104, 104, 104])
    const [later] = signals(...baseline, Array(10).fill(104))
    const [stronger] = signals(...baseline, Array(10).fill(110))
    expect(early.category).toBe('consolidate')
    expect(early.evidenceQuality).toBeGreaterThan(0)
    expect(early.evidenceQuality).toBeLessThan(later.evidenceQuality)
    expect(later.opportunity).toBeLessThan(stronger.opportunity)
    expect(stronger.opportunity).toBeLessThanOrEqual(1)
  })

  it('treats the same small change differently in steady and volatile scenarios', () => {
    const noisy = [90, 110, 90, 110, 90, 110, 90, 110, 90, 110]
    const recent = Array(10).fill(97)
    expect(signals(steady, steady, recent)[0].category).toBe('underperforming')
    expect(signals(noisy, noisy, recent)).toEqual([])
  })

  it('finds stronger peaks without a median rise and ignores one personal best', () => {
    expect(signals(...baseline, [100, 108, 100, 100, 108, 100, 100, 108, 100, 100])).toMatchObject([{
      category: 'potential', evidence: expect.stringContaining('8.0%'),
    }])
    expect(signals(...baseline, [...steady.slice(1), 200])).toEqual([])
  })

  it('distinguishes a widening spread from repeatedly high variation', () => {
    const wide = [90, 100, 110, 90, 100, 110, 90, 100, 110, 105]
    expect(signals(steady, steady, wide)).toMatchObject([{ category: 'inconsistent' }])
    expect(signals(wide, wide, wide)).toEqual([])
  })

  it('looks for repeated near misses against the lifetime PB and clears on a new PB', () => {
    const recent = [109, 100, 100, 109, 100, 100, 108, 100, 100, 100]
    const history = [
      { day: 1, scores: [Math.log(110)] },
      { day: 98, scores: [...steady, ...steady].map(x => Math.log(x)) },
      { day: 99, scores: recent.map(x => Math.log(x)) },
    ]
    expect(performanceSignals(history, today)).toContainEqual(expect.objectContaining({
      category: 'breakthrough', evidence: expect.stringContaining('3 of your last 10'),
    }))
    const improved = [...history, { day: today, scores: [Math.log(111)] }]
    expect(performanceSignals(improved, today).some(s => s.category === 'breakthrough')).toBe(false)
    expect(signals(...baseline, steady)).toEqual([])
  })

  it('flags sustained stalls with headroom only after substantial practice', () => {
    const flat = [98, 100, 101, 104, 100, 99, 100, 104, 100, 104]
    expect(signals(flat, flat, flat)).toEqual([])
    expect(signals(flat, flat, flat, flat)).toMatchObject([{ category: 'stalled' }])
    expect(signals(flat, flat, flat, flat.map(x => x + 10)).some(s => s.category === 'stalled')).toBe(false)
  })

  it('does not join unrelated practice stretches or count stale or future plays', () => {
    const earlier = { day: 80, scores: [...steady, ...steady].map(x => Math.log(x)) }
    const later = { day: 81, scores: steady.map(x => Math.log(x * 0.9)) }
    expect(performanceSignals([earlier, later], today)).toEqual([])
    expect(performanceSignals([earlier, { ...later, day: today }], today)).toEqual([])
    expect(performanceSignals([{ ...earlier, day: today }, { ...later, day: today + 1 }], today)).toEqual([])
  })
})
