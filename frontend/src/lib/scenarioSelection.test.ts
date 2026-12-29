import { describe, expect, it } from 'vitest'
import { NOW, run } from './analysis/testFixtures'
import { findScenarioName, recordsUnderName, resolveSelectedScenario, withSelectedScenario } from './scenarioSelection'
import { getScenarioName } from './utils'

describe('findScenarioName', () => {
  it('prefers an exact match over an earlier name that only normalizes the same', () => {
    expect(findScenarioName(['✦ ADAD Trance', 'ADAD Trance'], 'ADAD Trance')).toBe('ADAD Trance')
  })

  it('returns the local spelling of a benchmark name', () => {
    expect(findScenarioName(['Other', '✦ ADAD Trance'], 'adad trance')).toBe('✦ ADAD Trance')
  })

  it('finds nothing for unknown names or names with no letters or digits', () => {
    expect(findScenarioName(['Other'], 'ADAD Trance')).toBeUndefined()
    expect(findScenarioName(['✦'], '★')).toBeUndefined()
  })
})

describe('resolveSelectedScenario', () => {
  it('keeps a selection that has no loaded runs', () => {
    expect(resolveSelectedScenario(['Recent'], 'Old')).toBe('Old')
    expect(resolveSelectedScenario([], 'Old')).toBe('Old')
  })

  it('uses the local spelling, and the first name only when nothing is selected', () => {
    expect(resolveSelectedScenario(['Recent', '✦ Old'], 'Old')).toBe('✦ Old')
    expect(resolveSelectedScenario(['Recent', 'Old'], '')).toBe('Recent')
    expect(resolveSelectedScenario([], '')).toBe('')
  })
})

describe('withSelectedScenario', () => {
  it('adds the selection only when it is missing', () => {
    expect(withSelectedScenario(['A', 'B'], 'Old')).toEqual(['Old', 'A', 'B'])
    expect(withSelectedScenario(['A', 'B'], 'B')).toEqual(['A', 'B'])
    expect(withSelectedScenario(['A'], '')).toEqual(['A'])
  })
})

describe('recordsUnderName', () => {
  it('relabels other spellings, leaves the rest alone and does not mutate its input', () => {
    const records = [run(1, NOW, '✦ ADAD Trance'), run(2, NOW, 'ADAD Trance'), run(3, NOW, 'Other')]
    const before = structuredClone(records)
    const renamed = recordsUnderName(records, 'ADAD Trance')
    expect(renamed.map(getScenarioName)).toEqual(['ADAD Trance', 'ADAD Trance', 'Other'])
    expect(renamed.map(r => r.stats.Score)).toEqual([1, 2, 3])
    expect(records).toEqual(before)
  })
})
