import { expect, it } from 'vitest'
import { detectScoring } from './scoring'

const run = (score: number, seconds?: number) => ({ score, seconds, ts: 0, cm360: null })

it('recognizes a gauntlet across varying completion times with timestamp rounding', () => {
  expect(detectScoring([run(939.8, 60), run(945, 54.2), run(930, 69.7)])).toBe('decay')
})

it('recognizes fixed 60 second runs even with an occasional score near 940', () => {
  expect(detectScoring([run(940, 59.2), run(1100, 60), run(1200, 60.5)])).toBe('raw')
})

it('leaves sparse, ambiguous and conflicting samples unclassified', () => {
  expect(detectScoring([run(940, 60), run(950, 50), run(960)])).toBe('unknown')
  expect(detectScoring([run(940, 60), run(940, 60), run(941, 59)])).toBe('unknown')
  expect(detectScoring([run(940, 60), run(950, 50), run(800, 40)])).toBe('unknown')
})
