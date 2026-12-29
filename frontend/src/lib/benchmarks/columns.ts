// The benchmark table's grid geometry, as plain data.
//
// `BenchmarkScenarioRow` emits bare grid cells with no row wrapper, positionally
// — so a track list that disagrees with the row about which optional columns are
// present shifts every rank column silently. Two things guard against that: the
// flags travel as one `BenchmarkColumnFlags` object handed to the row, the header
// and this module alike, and the track list and the cell order are derived from a
// single spec rather than written out twice.

import {
  ENERGY_COL_WIDTH,
  HISTORY_COL_WIDTH,
  NOTES_COL_WIDTH,
  PADDING_COL_WIDTH,
  PLAYS_COL_WIDTH,
  RANK_MIN_WIDTH,
  SCORE_COL_WIDTH,
  THRESHOLD_COL_WIDTH,
} from './layout'

/** Which optional columns a benchmark table is showing. */
export type BenchmarkColumnFlags = {
  showNotesCol: boolean
  showTargetCol: boolean
  showHistoryCol: boolean
}

export type BenchmarkColumnArgs = BenchmarkColumnFlags & {
  scenarioWidth: number
  visibleRankCount: number
  hasEnergy: boolean
  /**
   * The track each rank column gets. Defaults to a flexible track with a usable
   * minimum, which is what the full table wants; a caller squeezing the table
   * into a narrow container can pass something that shrinks further.
   */
  rankTrack?: string
}

export type BenchmarkColumn = {
  /** Which cell of the row this track belongs to. Rank tracks are `rank0`, `rank1`, … */
  name: string
  track: string
  /** Fixed pixel width, when the track has one. Rank tracks flex, so they have none. */
  width?: number
}

const fixed = (name: string, width: number): BenchmarkColumn =>
  ({ name, width, track: `${width}px` })

/**
 * Every grid track the table lays down, in the order the row emits its cells.
 *
 * The single source both `benchmarkColumnsTemplate` and any cell-order assertion
 * read from, so the two cannot drift apart.
 */
export function benchmarkColumnSpec(args: BenchmarkColumnArgs): BenchmarkColumn[] {
  const rank = args.rankTrack ?? `minmax(${RANK_MIN_WIDTH}px,1fr)`
  const rankCount = Math.max(0, Math.floor(args.visibleRankCount || 0))

  return [
    fixed('scenario', Math.round(args.scenarioWidth)),
    fixed('gutterLeft', PADDING_COL_WIDTH),
    ...(args.showNotesCol ? [fixed('notes', NOTES_COL_WIDTH)] : []),
    ...(args.showTargetCol ? [fixed('target', THRESHOLD_COL_WIDTH)] : []),
    ...(args.showHistoryCol ? [fixed('history', HISTORY_COL_WIDTH)] : []),
    fixed('gutterRight', PADDING_COL_WIDTH),
    fixed('plays', PLAYS_COL_WIDTH),
    fixed('score', SCORE_COL_WIDTH),
    ...Array.from({ length: rankCount }, (_, i) => ({ name: `rank${i}`, track: rank })),
    ...(args.hasEnergy ? [fixed('energy', ENERGY_COL_WIDTH)] : []),
  ]
}

/** The `grid-template-columns` value for a benchmark table. */
export function benchmarkColumnsTemplate(args: BenchmarkColumnArgs): string {
  return benchmarkColumnSpec(args).map(c => c.track).join(' ')
}

/**
 * Width of the fixed left-hand tracks, through the Score column.
 *
 * `useScrollInteraction` uses it to leave the labels alone: a wheel over the
 * scenario name should scroll the page, and only a wheel over the rank columns
 * should scroll the table sideways.
 */
export function benchmarkExcludeLeftWidth(args: BenchmarkColumnArgs): number {
  const spec = benchmarkColumnSpec(args)
  const scoreAt = spec.findIndex(c => c.name === 'score')
  return spec
    .slice(0, scoreAt + 1)
    .reduce((sum, c) => sum + (c.width ?? 0), 0)
}
