import { expect, it } from 'vitest'
import { detectScoring } from './scoring'

const run = (ts: number, score: number, seconds?: number) => ({ ts, score, seconds, cm360: null })

it('recognizes a single timed run with timestamp rounding', () => {
  expect(detectScoring([run(1, 945, 54.2)])).toBe('decay')
  expect(detectScoring([run(1, 1100, 59.2)])).toBe('raw')
})

it('uses the newest timestamp regardless of how disk and live runs are ordered', () => {
  const history = [run(1, 1200, 60), run(3, 950, 50), run(2, 800, 30)]
  expect(detectScoring(history)).toBe('decay')
  expect(detectScoring([run(4, 1100, 60), ...history])).toBe('raw')
})

it('leaves overlapping runs unknown without conclusive history', () => {
  expect(detectScoring([run(1, 940, 60)])).toBe('unknown')
  expect(detectScoring([run(1, 800, 30), run(2, 941, 59), run(3, 940, 60)])).toBe('unknown')
})

it('resolves an overlap using the most recent conclusive earlier run in either direction', () => {
  const ambiguous = [run(6, 940, 60), run(4, 941, 59), run(5, 800), run(3, 800, 30)]
  const raw = run(2, 1200, 60)
  const gauntlet = run(2, 950, 50)
  expect(detectScoring([raw, ...ambiguous, run(1, 950, 50)])).toBe('raw')
  expect(detectScoring([run(1, 1200, 60), ...ambiguous, gauntlet])).toBe('decay')
})

it('does not fall back to older evidence when the latest timing is missing or unrecognized', () => {
  expect(detectScoring([])).toBe('unknown')
  for (const seconds of [undefined, 0, -1, NaN, Infinity, 30]) {
    expect(detectScoring([run(1, 950, 50), run(2, 800, seconds)])).toBe('unknown')
  }
})
