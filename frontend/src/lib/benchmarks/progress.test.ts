import { describe, expect, it } from 'vitest'
import type { BenchmarkProgress, ProgressCategory, ProgressScenario } from '../../types/ipc'
import { findScenarioInProgress, scenariosIn, scenariosInCategory } from './progress'

const scenario = (name: string, score: number): ProgressScenario => ({ name, score, scenarioRank: 0, thresholds: [0, 100] })
const progress = (...scenarios: ProgressScenario[]): BenchmarkProgress => ({
  overallRank: 0, benchmarkProgress: 0, ranks: [],
  categories: [{ name: 'Empty', groups: [] }, { name: 'C', groups: [{ scenarios }] }],
})

describe('findScenarioInProgress', () => {
  it('matches a decorated or differently cased local name', () => {
    const data = progress(scenario('Other', 1), scenario('ADAD Trance', 2))
    expect(findScenarioInProgress(data, '✦ ADAD Trance')?.score).toBe(2)
    expect(findScenarioInProgress(data, 'adad trance')?.score).toBe(2)
  })

  it('prefers an exact match over an earlier near match', () => {
    expect(findScenarioInProgress(progress(scenario('ADAD Trance', 1), scenario('✦ ADAD Trance', 2)), '✦ ADAD Trance')?.score).toBe(2)
  })

  it('returns null for a missing scenario, name or payload', () => {
    expect(findScenarioInProgress(progress(scenario('A', 1)), 'B')).toBeNull()
    expect(findScenarioInProgress(progress(scenario('A', 1)), '')).toBeNull()
    expect(findScenarioInProgress(null, 'A')).toBeNull()
  })
})

describe('scenariosIn', () => {
  const nameOf = (s: ProgressScenario) => s.name
  // As Go sends a group whose scenarios KovaaK's left out.
  const sparse: ProgressCategory = JSON.parse('{"name":"Sparse","groups":[{"scenarios":null}]}')

  it('lists scenarios in order across categories and groups', () => {
    const data: BenchmarkProgress = {
      ...progress(),
      categories: [
        { name: 'A', groups: [{ scenarios: [scenario('1', 0)] }, { scenarios: [scenario('2', 0), scenario('3', 0)] }] },
        { name: 'B', groups: [{ scenarios: [scenario('4', 0)] }] },
      ],
    }
    expect(scenariosIn(data).map(nameOf)).toEqual(['1', '2', '3', '4'])
    expect(scenariosInCategory(data.categories[0]).map(nameOf)).toEqual(['1', '2', '3'])
  })

  it('skips groups with null scenarios', () => {
    const data = progress(scenario('A', 1))
    expect(scenariosIn({ ...data, categories: [sparse, ...data.categories] }).map(nameOf)).toEqual(['A'])
    expect(scenariosInCategory(sparse)).toEqual([])
  })

  it('is empty without progress', () => {
    expect(scenariosIn(null)).toEqual([])
    expect(scenariosIn(undefined)).toEqual([])
  })
})
