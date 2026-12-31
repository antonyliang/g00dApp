import { describe, expect, it } from 'vitest'
import type { RatingRun } from './aimRating'
import { dateOfDayNumber, dayNumber } from './training'
import { trainingInsights, trainingMenu } from './trainingInsights'

const today = '2026-03-01'
const end = dayNumber(today)
function block(name: string, scores: number[], idle = 0, count = 8): RatingRun[] {
  return scores.flatMap((score, i) => Array.from({ length: count }, () => ({
    name, score, date: dateOfDayNumber(end - idle - scores.length + i) + ' 10:00:00',
  })))
}
const dip = block('Focus', [100, 100, 100, 85, 85, 85])
const gain = block('Air', [100, 100, 100, 120, 120, 120])

describe('training evidence', () => {
  it('compares sustained changes within each exact scenario regardless of input order', () => {
    const rows = trainingInsights([...gain, ...dip].reverse(), today)
    expect(rows).toMatchObject([
      { name: 'Focus', family: 'focus', category: 'regression', evidence: expect.stringContaining('-15.0%') },
      { name: 'Air', family: 'air', category: 'momentum', evidence: expect.stringContaining('+20.0%') },
    ])
    expect(rows.every(row => row.reason && row.evidence && row.priority > 0)).toBe(true)
  })

  it('measures timed gauntlets by inverse time', () => {
    const timed = block('Timed', [800, 800, 800, 900, 900, 900]).map(run => ({ ...run, seconds: 1000 - run.score }))
    expect(trainingInsights(timed, today)[0]).toMatchObject({
      category: 'momentum', evidence: expect.stringContaining('+100.0%'),
    })
  })

  it('rejects a single rough day, noisy comparisons, sparse sessions and unfinished runs', () => {
    const runs = [
      ...block('One', [100, 100, 100, 100, 100, 50]),
      ...block('Noisy', [50, 100, 150, 95, 95, 95]),
      ...block('Sparse', [100, 100, 100, 150, 150, 150], 0, 1),
      ...block('Today', [100, 100, 100, 150, 150, 150], -1),
      ...block('Burst', [100], 0, 300),
      ...block('Invalid', [100, 100, 100, NaN, 0, -1]),
    ]
    expect(trainingInsights(runs, today)).toEqual([])
  })

  it('identifies high-volume plateaus and repeated within-day gaps separately', () => {
    const steady = block('Steady', Array(8).fill(100))
    const uneven = block('Uneven', Array(6).fill(100)).map((run, i) => i % 8 < 5 ? run : { ...run, score: 125 })
    expect(trainingInsights([...steady, ...uneven], today)).toMatchObject([
      { category: 'consistency', name: 'Uneven', evidence: expect.stringContaining('25.0%') },
      { category: 'plateau', name: 'Steady', evidence: expect.stringContaining('8 training days') },
    ])
  })

  it('uses strict baseline progress and only suggests completing an unqualified family', () => {
    const close = block('Tracking Hard', Array(9).fill(100))
    expect(trainingInsights(close, today)).toContainEqual(expect.objectContaining({
      category: 'baseline', evidence: expect.stringContaining('32 of 40'),
    }))
    const qualified = block('Tracking', Array(10).fill(100), 31)
    expect(trainingInsights([...close, ...qualified], today).some(row => row.category === 'baseline')).toBe(false)
  })

  it('requires a qualified family and waits through the confidence grace period', () => {
    const stale = block('Tracking', Array(10).fill(100), 29)
    expect(trainingInsights(stale, today)).toMatchObject([{ category: 'recalibrate', name: 'Tracking' }])
    expect(trainingInsights(block('Tracking', Array(10).fill(100), 28), today)).toEqual([])
    expect(trainingInsights(block('Tracking', Array(8).fill(100), 40), today)).toEqual([])
  })

  it('uses practice share across the family and avoids flagging a general break', () => {
    const older = [...block('A', Array(5).fill(100), 15), ...block('B', Array(5).fill(100), 15)]
    expect(trainingInsights(older, today)).toEqual([])
    const rows = trainingInsights([...older, ...block('B Easy', Array(5).fill(100))], today)
    expect(rows).toMatchObject([{ family: 'a', category: 'imbalance', evidence: expect.stringContaining('50%') }])
  })

  it('suggests validating gains on a familiar stale sibling without inferring a decline', () => {
    const rows = trainingInsights([...gain, ...block('Air Easy', [100, 100, 100], 20),
      ...block('Air Hard', [100], 15)], today)
    expect(rows.find(row => row.category === 'transfer')).toMatchObject({
      name: 'Air Easy', confidence: 'medium', evidence: expect.stringContaining('21 days ago'),
    })
  })

  it('suggests the lagging sibling only when variants actually share a family', () => {
    const runs = [...gain, ...block('Switch', Array(6).fill(500))]
    expect(trainingInsights(runs, today).some(row => row.category === 'transfer')).toBe(false)
    const rows = trainingInsights(runs, today, [], { switch: 'air' })
    expect(rows.find(row => row.category === 'transfer')).toMatchObject({
      name: 'Switch', family: 'air', variants: expect.arrayContaining(['Air', 'Switch']),
    })
    expect(rows.find(row => row.category === 'momentum')?.name).toBe('Air')
  })
})

describe('training menus', () => {
  const rows = trainingInsights([...dip, ...gain, ...block('Extra', [100, 100, 100, 90, 90, 90]),
    ...block('Air Hard', Array(6).fill(100)), ...block('Stale', Array(10).fill(100), 60)], today)

  it('prioritizes distinct needs in a balanced menu and honors focused categories', () => {
    expect(trainingMenu(rows, 'balanced', 2, true).map(r => r.category)).toEqual(['regression', 'recalibrate'])
    expect(trainingMenu(rows, 'weaknesses', 2, true).map(r => r.category)).toEqual(['regression', 'regression'])
    expect(trainingMenu(rows, 'momentum', 5, true).map(r => r.name)).toEqual(['Air'])
    expect(trainingMenu(rows, 'recalibrate', 5, true).map(r => r.name)).toEqual(['Stale'])
  })

  it('returns all eligible alternatives after the first diversity pass', () => {
    const many = Array.from({ length: 2000 }, (_, index) => ({
      ...rows[0], name: 'Variant ' + index, family: 'Family ' + index,
    }))
    expect(trainingMenu(many, 'balanced', many.length, true)).toHaveLength(many.length)
  })

  it('uses only eligible suggestions and never repeats an exact variant', () => {
    const air = rows.filter(row => row.family === 'air')
    expect(trainingMenu(air, 'balanced', 3, true)).toHaveLength(1)
    expect(trainingMenu([...air, ...air], 'balanced', 3, false).map(r => r.name)).toEqual(['Air Hard', 'Air'])
    expect(trainingMenu([], 'balanced', 3, false)).toEqual([])
  })
})

it('prioritizes larger sustained drops and longer absences over alphabetical order', () => {
  const rows = trainingInsights([
    ...block('A', [100, 100, 100, 96, 96, 96]), ...dip,
    ...block('B', Array(10).fill(100), 30), ...block('Z', Array(10).fill(100), 90),
  ], today)
  expect(rows.filter(row => row.category === 'regression').map(row => row.name)).toEqual(['Focus', 'A'])
  expect(rows.filter(row => row.category === 'recalibrate').map(row => row.name)).toEqual(['Z', 'B'])
})
