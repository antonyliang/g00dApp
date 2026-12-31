import { describe, expect, it } from 'vitest'
import {
  autoHiddenRanks,
  visibleRanks,
  scenarioRanksIn,
} from './visibility'
import type { BenchmarkProgress } from '../../types/ipc'

const resolve = (total: number, ranks: number[], { auto = false, count = 4, manual = [] as number[] } = {}) =>
  visibleRanks(total, autoHiddenRanks(total, ranks, auto, count), new Set(manual))

describe('autoHiddenRanks', () => {
  it('hides nothing while the feature is off', () => {
    expect(autoHiddenRanks(6, [3, 4], false, 4)).toEqual(new Set())
  })

  it('hides the ranks every scenario has cleared, from the left', () => {
    // The weakest scenario has cleared 2 ranks, so columns 0 and 1 are dead
    // weight for everyone.
    expect(autoHiddenRanks(6, [2, 4, 5], true, 4)).toEqual(new Set([0, 1]))
  })

  it('keeps the requested number of columns visible', () => {
    // Everyone has cleared 5 of 6, but 4 columns must survive.
    expect(autoHiddenRanks(6, [5, 5], true, 4)).toEqual(new Set([0, 1]))
  })

  it('hides nothing when the weakest scenario has cleared nothing', () => {
    expect(autoHiddenRanks(6, [0, 5], true, 4)).toEqual(new Set())
  })

  it('hides nothing without ranks or scenarios to go on', () => {
    expect(autoHiddenRanks(0, [3], true, 4)).toEqual(new Set())
    expect(autoHiddenRanks(6, [], true, 4)).toEqual(new Set())
  })
})

describe('resolveVisibleRankIndices', () => {
  it('shows every rank by default', () => {
    expect(resolve(4, [1, 2])).toEqual([0, 1, 2, 3])
  })

  it('drops the ranks the user hid by hand', () => {
    expect(resolve(4, [0], { manual: [1, 2] }))
      .toEqual([0, 3])
  })

  it('combines manual hiding with auto-hiding', () => {
    const s = { auto: true, count: 4, manual: [5] }
    // Ranks 0 and 1 auto-hide (every scenario cleared them), 5 is hidden by hand.
    expect(resolve(6, [2, 3], s)).toEqual([2, 3, 4])
  })

  it('keeps the last rank rather than hiding every column', () => {
    // A table with no rank columns has nothing to measure against.
    expect(resolve(3, [0], { manual: [0, 1, 2] }))
      .toEqual([2])
  })

  it('has nothing to show for a benchmark with no ranks', () => {
    expect(resolve(0, [])).toEqual([])
  })

  it('does not mutate the caller\'s scenario ranks', () => {
    const ranks = [3, 1, 2]
    resolve(6, ranks, { auto: true })
    expect(ranks).toEqual([3, 1, 2])
  })
})

describe('scenarioRanksIn', () => {
  it('flattens every scenario across categories and groups', () => {
    const progress = {
      categories: [
        { name: 'Clicking', groups: [{ scenarios: [{ scenarioRank: 3 }, { scenarioRank: 1 }] }] },
        { name: 'Tracking', groups: [{ scenarios: [{ scenarioRank: 2 }] }, { scenarios: [] }] },
      ],
    } as unknown as BenchmarkProgress
    expect(scenarioRanksIn(progress)).toEqual([3, 1, 2])
  })

  it('treats a missing rank as zero, so auto-hiding stays conservative', () => {
    const progress = {
      categories: [{ name: 'C', groups: [{ scenarios: [{}, { scenarioRank: 4 }] }] }],
    } as unknown as BenchmarkProgress
    expect(scenarioRanksIn(progress)).toEqual([0, 4])
  })

  it('copes with an absent progress', () => {
    expect(scenarioRanksIn(null)).toEqual([])
    expect(scenarioRanksIn(undefined)).toEqual([])
    expect(scenarioRanksIn({} as BenchmarkProgress)).toEqual([])
  })
})
