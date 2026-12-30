import { expect, it } from 'vitest'
import { aimRating, type RatingHistory } from './aimRating'
import { diamondComparison, REFERENCE_COUNT } from './diamondComparison'
import references from './diamondReference.json'

it('compares sustained estimates to the reference without moving personal history', () => {
  expect(REFERENCE_COUNT).toBe(114)
  const runs = references.slice(0, 10).flatMap(({ name, median }) =>
    Array.from({ length: 80 }, (_, i) => ({
      name: '✦ ' + name.toUpperCase(), score: median * 2,
      date: '2026-03-0' + (i < 40 ? 1 : 2 + Math.floor((i - 40) / 8)) + ' 12:00:00',
    })))
  const history = aimRating(runs, '2026-03-08')
  const snapshot = structuredClone(history)
  expect(diamondComparison(history.progress).index).toBeCloseTo(2000)
  expect(history.days.map(d => d.rating)).toEqual([1000, 1000])
  expect(history).toEqual(snapshot)
})

it('requires ten qualified matches and ignores new variants, unmatched and incomplete scenarios', () => {
  const nine = references.slice(0, 9).map(({ name, median }) => ({
    name, samples: 40, familiarization: 40,
    estimate: { mode: 'raw' as const, date: '2026-01-01', score: median },
  }))
  const result = diamondComparison([...nine, { ...nine[0], name: nine[0].name + ' faster' },
    { name: references[9].name, samples: 39, familiarization: 40 }])
  expect(result.index).toBeNull()
  expect(result.matches).toHaveLength(9)
})

it('credits faster gauntlet times and balances proportional gains and losses', () => {
  const timed = references.find(r => r.name === 'Air Pure Medium')!
  const rows: RatingHistory['progress'] = [timed, ...references.slice(0, 9)].map(({name, median}, i) => ({
    name, samples: 40, familiarization: 40,
    estimate: { mode: i === 0 ? 'decay' : 'raw', date: '2026-03-01',
      score: i === 0 ? 1000 - (1000 - median) / 2 : i === 1 ? median / 2 : median },
  }))
  const result = diamondComparison(rows)
  expect(result.matches.find(m => m.name === timed.name)?.ratio).toBeCloseTo(2)
  expect(result.index).toBeCloseTo(1000)
})
