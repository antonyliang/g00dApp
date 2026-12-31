import { expect, it } from 'vitest'
import { confidenceRetention, returnChange, updateForm } from './ratingForm'

it('starts fading only after four weeks and crosses the return threshold after 38 days', () => {
  expect(confidenceRetention(28)).toBe(1)
  expect(confidenceRetention(37)).toBeGreaterThan(0.8)
  expect(confidenceRetention(38)).toBeLessThan(0.8)
  expect(confidenceRetention(58)).toBe(0.5)
})

it('requires breadth even when confidence has already recovered and counts practice by weight', () => {
  const practice = new Map([['A', 2], ['B', 8]])
  const weights = new Map([['A', { max: 1 }], ['B', { max: 1 }]])
  const start = updateForm(undefined, 1200, weights, 1, practice)
  const stale = new Map([['A', { max: 0.75 }], ['B', { max: 0.75 }]])
  let state = updateForm(start, 1200, stale, 43)
  for (const day of [43, 44, 45]) {
    state = updateForm(state, 1100, new Map([...stale, ['A', { max: 1 }]]), day, new Map([['A', 8]]))
  }
  expect(state.form.confidence).toBeGreaterThan(0.8)
  expect(state.form.status).toBe('recalibrating')
  expect(state.form.recovery?.coverage).toBeLessThan(0.6)
  expect(updateForm(state, 1110, weights, 46, practice).form.status).toBe('calibrated')
  expect(updateForm(state, 1100, stale, 100).form.recovery).toMatchObject({ trainingDays: 0, preBreak: 1100, coverage: 0 })
})

it('refunds actual losses proportionally and credits only excess progress at the new weight', () => {
  const dip = returnChange(-100, 0.5, 0.1)
  expect(dip.points).toBeCloseTo(-5)
  const partial = returnChange(40, 1, 0.2, dip.loss)
  expect(partial.points).toBeCloseTo(2)
  const gain = returnChange(70, 1, 0.2, partial.loss)
  expect(gain.loss).toBeUndefined()
  expect(gain.points).toBeCloseTo(5)
  expect(dip.familyPoints + partial.familyPoints + gain.familyPoints).toBeCloseTo(10)
})
