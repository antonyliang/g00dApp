import { memo, useMemo } from 'react'
import type { BenchmarkRowActions } from '../../hooks/useBenchmarkRowActions'
import type { TargetMode } from '../../lib/benchmarks/target'
import type { BenchmarkColumnFlags } from '../../lib/benchmarks/columns'
import type { BenchmarkRowRef } from '../../lib/trainer/benchmarkRefs'
import { playCountFor } from '../../lib/utils'
import type { RankDef } from '../../types/ipc'
import { BenchmarkScenarioRow } from '../benchmarks/BenchmarkScenarioRow'
import { CompactBenchmarkHeader } from './CompactBenchmarkHeader'

type InlineBenchmarkRowsProps = {
  /** Every benchmark row belonging to one scenario. */
  refs: readonly BenchmarkRowRef[]
  /** Grid template, shared page-wide so every block's columns line up. */
  template: string
  columns: BenchmarkColumnFlags
  mode?: TargetMode
  /** App settings, for the per-scenario target formula. Fetched once per page. */
  settings: any
  /** Play counts keyed by `normalizeScenarioKey`. */
  playCounts: Map<string, number>
  /** Target fraction of the high score, e.g. 0.95. */
  threshold: number
  actions: BenchmarkRowActions
}

/**
 * One scenario's benchmark rows, rendered inline below its goals.
 *
 * `BenchmarkScenarioRow` emits bare grid cells, so each row gets its own
 * single-row grid on the shared template. Energy is off deliberately:
 * `EnergyCell` spans `g.scenarios.length` grid rows for a group-level value,
 * which assumes the multi-row grid of the full table.
 */
export const InlineBenchmarkRows = memo(function InlineBenchmarkRows({
  refs,
  template,
  columns,
  mode,
  settings,
  playCounts,
  threshold,
  actions,
}: InlineBenchmarkRowsProps) {
  // One header per distinct rank ladder. A scenario usually sits in benchmark
  // difficulties that share one, so this is normally a single header; when it
  // genuinely spans two ladders, a second header beats mislabelled columns.
  const ladders = useMemo(() => groupByRankLadder(refs), [refs])

  if (refs.length === 0) return null

  return (
    // Tinted and inset so stacked scenarios read as separate blocks, and set off
    // from whatever names the scenario above. surface-3, not surface-2, or the
    // rank bars' unfilled halves vanish into it.
    <div className="mt-3 p-2 rounded bg-surface-3 space-y-3">
      {ladders.map(({ signature, visibleRanks, refs: laddered }) => (
        <div key={signature} className="space-y-1">
          <CompactBenchmarkHeader
            template={template}
            columns={columns}
            visibleRanks={visibleRanks}
          />
          {laddered.map(ref => (
            <div key={ref.key} className="space-y-0.5">
              {/* Above the grid rather than beside it: a leading flex cell would
                  shift this grid's left edge out of line with the header. */}
              <div
                className="text-[10px] uppercase tracking-wide sticky left-0 w-fit"
                style={{ color: ref.color ? `color-mix(in srgb, ${ref.color}, white)` : undefined }}
              >
                {ref.benchLabel}
                {ref.difficultyName && (
                  <span className="text-secondary normal-case"> · {ref.difficultyName}</span>
                )}
              </div>
              <div className="grid gap-1" style={{ gridTemplateColumns: template }}>
                <BenchmarkScenarioRow
                  s={ref.scenario}
                  g={ref.group}
                  si={0}
                  compactMode
                  showNotesCol={columns.showNotesCol}
                  showTargetCol={columns.showTargetCol}
                  showHistoryCol={columns.showHistoryCol}
                  threshold={threshold}
                  mode={mode}
                  settings={settings}
                  ranks={ref.ranks}
                  visibleRankIndices={ref.visibleRankIndices}
                  energy={null}
                  playCount={playCountFor(playCounts, ref.scenario.name)}
                  // The row knows its scenario's thresholds but not its
                  // benchmark's rank ladder, so bind that here.
                  handleContextMenu={(e, name, thresholds) =>
                    actions.handleContextMenu(e, name, thresholds, ref.ranks)}
                  openNotes={actions.openNotes}
                  openHistory={(name, thresholds) =>
                    actions.openHistory(name, thresholds, ref.ranks)}
                  openInSessions={actions.openInSessions}
                />
              </div>
            </div>
          ))}
        </div>
      ))}
    </div>
  )
})

type RankLadder = {
  signature: string
  visibleRanks: RankDef[]
  refs: BenchmarkRowRef[]
}

/** Buckets refs by the rank columns they show, so one header can label each bucket. */
function groupByRankLadder(refs: readonly BenchmarkRowRef[]): RankLadder[] {
  const bySignature = new Map<string, RankLadder>()
  for (const ref of refs) {
    const visibleRanks = ref.visibleRankIndices.map(i => ref.ranks[i]).filter(Boolean)
    const signature = visibleRanks.map(r => r.name).join('|')
    const bucket = bySignature.get(signature)
    if (bucket) bucket.refs.push(ref)
    else bySignature.set(signature, { signature, visibleRanks, refs: [ref] })
  }
  return Array.from(bySignature.values())
}
