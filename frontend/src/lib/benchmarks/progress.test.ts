import { describe, expect, it } from 'vitest'
import type { BenchmarkProgress, ProgressScenario } from '../../types/ipc'
import { findScenarioInProgress } from './progress'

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
