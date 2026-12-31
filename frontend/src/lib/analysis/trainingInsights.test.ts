import { describe, expect, it } from 'vitest'
import { aimRating, liveRatingProgress, type RatingRun } from './aimRating'
import { dateOfDayNumber, dayNumber } from './training'
import { practiceRelevance, trainingInsights, trainingMenu, trainingMenuOptions } from './trainingInsights'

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
      { name: 'Air', family: 'air', category: 'momentum', evidence: expect.stringContaining('+20.0%') },
      { name: 'Focus', family: 'focus', category: 'regression', evidence: expect.stringContaining('-15.0%') },
    ])
    expect(rows.every(row => row.reason && row.evidence && row.priority > 0)).toBe(true)
  })

  it('recognizes weekly practice without bridging a long interruption', () => {
    const weekly = [100, 100, 100, 85, 85, 85].flatMap((score, i) => block('Weekly', [score], (5 - i) * 7, 3))
    expect(trainingInsights(weekly, today)).toMatchObject([{ category: 'regression' }])
    const interrupted = [...block('Break', [100, 100, 100, 85], 30), ...block('Break', [85, 85])]
    expect(trainingInsights(interrupted, today)).toEqual([])
  })

  it('detects repeated within-day gaps before a six-day trend exists', () => {
    const uneven = (idle: number) => block('Uneven', Array(4).fill(100), idle)
      .map((run, i) => i % 8 < 5 ? run : { ...run, score: 125 })
    expect(trainingInsights(uneven(0), today)).toMatchObject([{ category: 'consistency' }])
    expect(trainingInsights(uneven(8), today)).toEqual([])
  })

  it('measures timed gauntlets by inverse time', () => {
    const timed = block('Timed', [800, 800, 800, 900, 900, 900]).map(run => ({ ...run, seconds: 1000 - run.score }))
    expect(trainingInsights(timed, today)[0]).toMatchObject({
      category: 'momentum', evidence: expect.stringContaining('+100.0%'),
    })
  })

  it('rejects a single rough day, noisy comparisons, sparse sessions and future runs', () => {
    const runs = [
      ...block('One', [100, 100, 100, 100, 100, 50]),
      ...block('Noisy', [50, 100, 150, 95, 95, 95]),
      ...block('Sparse', [100, 100, 100, 150, 150, 150], 0, 1),
      ...block('Future', [100, 100, 100, 100, 100, 150], -2, 10),
      ...block('Burst', [100], 0, 300),
      ...block('Invalid', [100, 100, 100, NaN, 0, -1]),
    ]
    expect(trainingInsights(runs, today)).toEqual([])
  })

  it('updates a trend as soon as today has enough plays', () => {
    const runs = block('Today', [100, 100, 100, 150, 150, 150], -1, 3)
    expect(trainingInsights(runs.slice(0, -1), today)).toEqual([])
    expect(trainingInsights(runs, today)).toMatchObject([{ category: 'momentum' }])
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

  it('counts effective runs toward a baseline immediately and clears it on qualification', () => {
    const runs = block('Tracking', Array(10).fill(100), -1)
    expect(trainingInsights(runs.slice(0, -1), today).find(row => row.category === 'baseline')?.evidence).toContain('39 of 40')
    expect(trainingInsights(runs, today).some(row => row.category === 'baseline')).toBe(false)
  })

  it('suggests established families only below 80% confidence', () => {
    const stale = block('Tracking', Array(10).fill(100), 38)
    expect(trainingInsights(stale, today)).toMatchObject([{
      category: 'recalibrate', name: 'Tracking', evidence: expect.stringContaining('38 idle days · 79% confidence'),
    }])
    expect(trainingInsights(block('Tracking', Array(10).fill(100), 37), today)).toEqual([])
    expect(trainingInsights(block('Tracking', Array(8).fill(100), 40), today)).toEqual([])
  })

  it('keeps long names and deadlines out of recovery guidance', () => {
    const [row] = trainingInsights(block('B180 Voltaic Easy 92%', Array(10).fill(100), 266), today)
    expect(row.evidence).toBe('266 idle days · 0% confidence\nAim for 10 plays to restore full confidence')
  })

  it('clears the entire family at exactly 80% while still showing the full recovery target below it', () => {
    const stale = [...block('Tracking', Array(10).fill(100), 58), ...block('Tracking Hard', Array(10).fill(100), 90)]
    const live = block('Tracking', [100], -1, 2)
    expect(trainingInsights(stale, today)[0].evidence).toBe('58 idle days · 50% confidence\nAim for 5 plays to restore full confidence')
    const [row] = trainingInsights([...stale, ...live], today)
    expect(row.evidence).toBe('70% confidence after returning\nAim for 3 plays to restore full confidence')
    expect(row.variantEvidence?.get('Tracking Hard')).toContain('90 idle days')
    expect(trainingInsights([...stale, ...live, ...block('Tracking', [100], -1, 1)], today)).toEqual([])
  })

  it('keeps live recovery separate from published opening confidence', () => {
    const runs = [...block('Tracking', Array(10).fill(100), 58), ...block('Tracking', [100], -1, 1)]
    expect(liveRatingProgress(runs, today, [], {})[0].recovery).toEqual({ confidence: 0.6, idleDays: 0, runs: 4 })
    expect(aimRating(runs, today).progress[0].recovery).toEqual({ confidence: 0.5, idleDays: 58, runs: 5 })
  })

  it('excludes a four-play sibling from recalibration even after 104 family plays', () => {
    const runs = [...block('Tracking', Array(13).fill(100), 90), ...block('Tracking Easy', [100], 1, 4)]
    const [row] = trainingInsights(runs, today)
    expect(row).toMatchObject({ category: 'recalibrate', name: 'Tracking', variants: ['Tracking'] })
    expect(row.variantEvidence?.has('Tracking Easy')).toBe(false)
  })

  it('restores full confidence with ten plays even after a long break', () => {
    const stale = block('Tracking', Array(10).fill(100), 266)
    const tomorrow = dateOfDayNumber(end + 1)
    const almost = [...stale, ...block('Tracking', [100], -1, 9)]
    expect(trainingInsights(almost, tomorrow)).toEqual([])
    expect(aimRating(almost, tomorrow).progress[0].recovery?.runs).toBe(1)
    expect(aimRating([...stale, ...block('Tracking', [100], -1, 10)], tomorrow).progress[0].recovery?.confidence).toBe(1)
  })

  it('bases family recovery on its strongest established variant and rounds up a fractional target', () => {
    const old = block('Tracking', Array(10).fill(100), 90)
    const stronger = block('Tracking Hard', Array(10).fill(100), 59)
    const [row] = trainingInsights([...old, ...stronger], today)
    expect(row.name).toBe('Tracking Hard')
    expect(row.evidence).toContain('Aim for 6 plays to restore full confidence')
    expect(row.variantEvidence?.get('Tracking')).toContain('Aim for 8 plays')
    expect(row.variants).toEqual(['Tracking Hard', 'Tracking'])
    const active = block('Tracking Easy', Array(10).fill(100), 10)
    expect(trainingInsights([...old, ...stronger, ...active], today).some(r => r.category === 'recalibrate')).toBe(false)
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

  it('ranks across categories in a balanced menu and honors focused categories', () => {
    expect(trainingMenu(rows, 'balanced', 2, true).map(r => r.category)).toEqual(['transfer', 'regression'])
    expect(trainingMenu(rows, 'weaknesses', 2, true).map(r => r.category)).toEqual(['transfer', 'regression'])
    expect(trainingMenu(rows, 'momentum', 5, true).map(r => r.name)).toEqual(['Air'])
    expect(trainingMenu(rows, 'recalibrate', 5, true).map(r => r.name)).toEqual(['Stale'])
  })

  it('ranks current evidence ahead of a stale backlog without restricting category counts', () => {
    const stale = Array.from({ length: 25 }, (_, i) => block('Stale ' + i, Array(10).fill(100), 60 + i)).flat()
    const pool = trainingInsights([...stale, ...block('Steady', Array(8).fill(100)),
      ...block('Missing', Array(10).fill(100), 15)], today)
    expect(pool).toHaveLength(27)
    expect(trainingMenu(pool, 'balanced', 6, true).map(row => row.category))
      .toEqual(['imbalance', 'plateau', 'recalibrate', 'recalibrate', 'recalibrate', 'recalibrate'])
    expect(trainingMenu(pool, 'recalibrate', 6, true)).toHaveLength(6)
    expect(trainingMenuOptions(pool, 'balanced')).toHaveLength(27)
    expect(trainingMenuOptions(pool, 'weaknesses')).toHaveLength(2)
    const idle = pool.filter(row => row.category === 'recalibrate')
    expect(trainingMenu(idle, 'balanced', 6, true)).toEqual(idle.slice(0, 6))
    expect(trainingMenu([...pool, ...trainingInsights([...gain, ...dip], today)], 'balanced', 6, true)
      .filter(row => row.category === 'recalibrate')).toHaveLength(2)
  })

  it('returns all unique families when they have the same need', () => {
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

it('prioritizes larger sustained drops and more recent practice over alphabetical order', () => {
  const rows = trainingInsights([
    ...block('A', [100, 100, 100, 96, 96, 96]), ...dip,
    ...block('B', Array(10).fill(100), 40), ...block('Z', Array(10).fill(100), 90),
  ], today)
  expect(rows.filter(row => row.category === 'regression').map(row => row.name)).toEqual(['Focus', 'A'])
  expect(rows.filter(row => row.category === 'recalibrate').map(row => row.name)).toEqual(['B', 'Z'])
})


it('values regular practice across weeks and reduces relevance as a scenario ages', () => {
  const regular = [1, 8, 15, 22, 29, 36]
  expect(practiceRelevance(regular, 37)).toBeGreaterThan(practiceRelevance([31, 32, 33, 34, 35, 36], 37))
  expect(practiceRelevance(regular, 37)).toBeGreaterThan(practiceRelevance(regular, 100))
  expect(practiceRelevance([], 37)).toBe(0)
})

it('recognizes a neglected dip only when other training continues and clears it on return', () => {
  const neglected = block('Past', [100, 100, 100, 85, 85, 85], 25)
  const active = [...neglected, ...gain]
  expect(trainingInsights(neglected, today)).toEqual([])
  expect(trainingInsights(active, today)).toContainEqual(expect.objectContaining({
    name: 'Past', category: 'neglected', evidence: expect.stringContaining('15.0%'),
  }))
  expect(trainingInsights([...active, ...block('Past', [90], -1, 1)], today).some(row => row.category === 'neglected')).toBe(false)
})

it('lets rolling evidence and benchmarks compete against older recalibrations without waiting six days', () => {
  const history = [
    ...block('Tracking', [100, 100, 100, 94], 0, 10),
    ...block('Switch', [100, 100, 100, 110], 0, 10),
    ...block('Air', [100, 100, 100]),
    ...block('Old', Array(10).fill(100), 180),
  ]
  const weaknesses = new Map([['air', { opportunity: 0.8, evidenceQuality: 0.75, evidence: 'Gold', reason: 'Lower rank' }]])
  const rows = trainingInsights(history.reverse(), today, [], {}, weaknesses)
  expect(trainingMenu(rows, 'balanced', 3, true).map(row => row.category).sort()).toEqual(['consolidate', 'relative', 'underperforming'])
  expect(trainingMenu(rows, 'momentum', 3, true).map(row => row.name)).toEqual(['Switch'])
  expect(trainingMenu(rows, 'weaknesses', 3, true).map(row => row.name)).toEqual(['Tracking', 'Air'])
})

it('allows multiple strong signals of the same kind to outrank a different category', () => {
  const rows = trainingInsights([...dip, ...block('Extra', [100, 100, 100, 90, 90, 90]),
    ...block('Stale', Array(10).fill(100), 50)], today)
  expect(trainingMenu(rows, 'balanced', 2, true).map(row => row.category)).toEqual(['regression', 'regression'])
})
