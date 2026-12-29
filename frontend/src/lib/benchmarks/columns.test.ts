import { describe, expect, it } from 'vitest'
import {
  benchmarkColumnSpec,
  benchmarkColumnsTemplate,
  benchmarkExcludeLeftWidth,
  type BenchmarkColumnArgs,
} from './columns'
import {
  HISTORY_COL_WIDTH,
  NOTES_COL_WIDTH,
  PADDING_COL_WIDTH,
  PLAYS_COL_WIDTH,
  SCORE_COL_WIDTH,
  THRESHOLD_COL_WIDTH,
} from './layout'

const base: BenchmarkColumnArgs = {
  scenarioWidth: 220,
  visibleRankCount: 3,
  hasEnergy: false,
  showNotesCol: true,
  showTargetCol: true,
  showHistoryCol: true,
}

const names = (args: Partial<BenchmarkColumnArgs> = {}) =>
  benchmarkColumnSpec({ ...base, ...args }).map(c => c.name)

/** Every combination of the three optional columns, plus energy. */
const flagCombos = () => {
  const combos: Array<Partial<BenchmarkColumnArgs>> = []
  for (const showNotesCol of [false, true]) {
    for (const showTargetCol of [false, true]) {
      for (const showHistoryCol of [false, true]) {
        for (const hasEnergy of [false, true]) {
          combos.push({ showNotesCol, showTargetCol, showHistoryCol, hasEnergy })
        }
      }
    }
  }
  return combos
}

describe('benchmarkColumnSpec', () => {
  it('lays the cells down in the order the row emits them', () => {
    expect(names()).toEqual([
      'scenario', 'gutterLeft', 'notes', 'target', 'history',
      'gutterRight', 'plays', 'score', 'rank0', 'rank1', 'rank2',
    ])
  })

  it('drops the track for every column the table is not showing', () => {
    expect(names({
      showNotesCol: false, showTargetCol: false, showHistoryCol: false,
    })).toEqual(['scenario', 'gutterLeft', 'gutterRight', 'plays', 'score', 'rank0', 'rank1', 'rank2'])
  })

  it('puts energy after the ranks', () => {
    expect(names({ hasEnergy: true }).at(-1)).toBe('energy')
  })

  it('always keeps the fixed cells the row emits unconditionally', () => {
    // The row emits these whatever the flags say, so a missing track would shift
    // everything after it.
    for (const combo of flagCombos()) {
      expect(names(combo)).toEqual(
        expect.arrayContaining(['scenario', 'gutterLeft', 'gutterRight', 'plays', 'score']),
      )
    }
  })

  it('emits one track per visible rank, however many that is', () => {
    expect(names({ visibleRankCount: 0 })).not.toContain('rank0')
    expect(benchmarkColumnSpec({ ...base, visibleRankCount: 7 })
      .filter(c => c.name.startsWith('rank'))).toHaveLength(7)
  })

  it('ignores a nonsensical rank count', () => {
    expect(names({ visibleRankCount: -3 })).not.toContain('rank0')
    expect(names({ visibleRankCount: 2.7 }).filter(n => n.startsWith('rank'))).toHaveLength(2)
  })
})

describe('benchmarkColumnsTemplate', () => {
  it('lays down exactly one track per cell, for every flag combination', () => {
    // The invariant the positional grid depends on.
    for (const combo of flagCombos()) {
      const args = { ...base, ...combo }
      expect(benchmarkColumnsTemplate(args).split(' ')).toHaveLength(
        benchmarkColumnSpec(args).length,
      )
    }
  })

  it('rounds the scenario width, which is dragged to a fraction', () => {
    expect(benchmarkColumnsTemplate({ ...base, scenarioWidth: 219.6 })).toMatch(/^220px /)
  })

  it('reserves room for a numeric target', () => {
    expect(benchmarkColumnsTemplate(base))
      .toContain(`${THRESHOLD_COL_WIDTH}px`)
  })

  it('flexes the rank tracks by default and takes an override', () => {
    expect(benchmarkColumnsTemplate(base)).toContain('minmax(120px,1fr)')
    expect(benchmarkColumnsTemplate({ ...base, rankTrack: 'minmax(0,1fr)' }))
      .toContain('minmax(0,1fr)')
  })
})

describe('benchmarkExcludeLeftWidth', () => {
  it('sums the fixed tracks through Score, and no further', () => {
    expect(benchmarkExcludeLeftWidth(base)).toBe(
      220 + PADDING_COL_WIDTH + NOTES_COL_WIDTH + THRESHOLD_COL_WIDTH +
      HISTORY_COL_WIDTH + PADDING_COL_WIDTH + PLAYS_COL_WIDTH + SCORE_COL_WIDTH,
    )
  })

  it('shrinks with the columns the table drops', () => {
    expect(benchmarkExcludeLeftWidth({
      ...base, showNotesCol: false, showTargetCol: false, showHistoryCol: false,
    })).toBe(220 + PADDING_COL_WIDTH + PADDING_COL_WIDTH + PLAYS_COL_WIDTH + SCORE_COL_WIDTH)
  })

  it('never counts the rank or energy tracks', () => {
    const withEnergy = benchmarkExcludeLeftWidth({ ...base, hasEnergy: true })
    expect(withEnergy).toBe(benchmarkExcludeLeftWidth(base))
    expect(benchmarkExcludeLeftWidth({ ...base, visibleRankCount: 9 }))
      .toBe(benchmarkExcludeLeftWidth(base))
  })
})
