import { expect, it } from 'vitest'
import { menuAdditions, menuPlan } from './menu'
import { addGoal, addTracked, recalibrateGoals, seedMissingTargets, updateGoal } from './tracker'

it('recomputes PB goals on reuse and preserves edited scores without carrying over progress', () => {
  const goals = addGoal(addTracked([], 'Air'), 'Air', 100, 0.85, 'raw')
  const seeded = seedMissingTargets(goals, new Map([['Air', 100]]), 0.95)
  const edited = updateGoal(seeded, 'Air', 'g1', { threshold: 92, cm360: 20 })
  const anchored = seedMissingTargets(edited, new Map([['Air', 100]]))
  const saved = menuPlan([{ ...anchored[0], countsFrom: 800 }], 0.9)
  const restarted = seedMissingTargets(saved, new Map([['Air', 200]]), 0.9)
  expect(restarted[0].goals.map(g => g.threshold)).toEqual([92, 170])
  const updated = recalibrateGoals(restarted, new Map([['Air', 200]]), new Map([['Air', 'raw']]))
  expect(updated[0].goals.map(g => g.threshold)).toEqual([184, 170])
  expect(restarted[0].goals[0].cm360).toBe(20)
  expect(restarted[0].countsFrom).toBeUndefined()
  expect(seeded[0].goals[1].threshold).toBe(85)
})

it('skips aliases, duplicates and empty names without replacing existing goals', () => {
  const current = addTracked([], 'Air', 0.85)
  const additions = menuAdditions(current, ['✦ AIR', '  BeanTS ', 'beants', '   '], 0.93)
  expect(additions).toMatchObject([{ name: 'BeanTS', goals: [{ seedRatio: 0.93, achieved: null }] }])
  expect(current).toMatchObject([{ name: 'Air', goals: [{ seedRatio: 0.85 }] }])
})
