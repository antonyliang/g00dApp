import { Settings2 } from 'lucide-react'
import { memo, useState } from 'react'
import { useBenchmarkVisibility } from '../../hooks/useBenchmarkVisibility'
import { INLINE_SCENARIO_COL_WIDTH, RANK_MIN_WIDTH } from '../../lib/benchmarks/layout'
import { RankVisibilityControls } from '../benchmarks/BenchmarkControls'
import { Modal } from '../shared/Modal'
import type { BenchmarkRowActions } from '../../hooks/useBenchmarkRowActions'
import type { TargetMode } from '../../lib/benchmarks/target'
import { benchmarkColumnsTemplate, type BenchmarkColumnFlags } from '../../lib/benchmarks/columns'
import type { BenchmarkRowRef } from '../../lib/trainer/benchmarkRefs'
import { playCountFor } from '../../lib/utils'
import { BenchmarkScenarioRow } from '../benchmarks/BenchmarkScenarioRow'
import { CompactBenchmarkHeader } from './CompactBenchmarkHeader'

type InlineBenchmarkRowsProps = {
  /** Every benchmark row belonging to one scenario. */
  refs: readonly BenchmarkRowRef[]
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

export const InlineBenchmarkRows = memo(function InlineBenchmarkRows({ refs, ...props }: InlineBenchmarkRowsProps) {
  if (!refs.length) return null
  return (
    <div className="mt-3 p-2 rounded bg-surface-3 space-y-3">
      {refs.map(row => <InlineBenchmarkRow key={row.key} row={row} {...props} />)}
    </div>
  )
})

// Each difficulty has its own visibility preferences. Keep the tracks fixed
// so hiding a rank also shrinks the scrollable width without shifting Score.
function InlineBenchmarkRow({
  row, columns, mode, settings, playCounts, threshold, actions,
}: Omit<InlineBenchmarkRowsProps, 'refs'> & { row: BenchmarkRowRef }) {
  const [showSettings, setShowSettings] = useState(false)
  const visibility = useBenchmarkVisibility(row.playedProgress, row.benchmarkId)
  const template = benchmarkColumnsTemplate({
    ...columns,
    scenarioWidth: INLINE_SCENARIO_COL_WIDTH,
    visibleRankCount: visibility.visibleRankIndices.length,
    hasEnergy: false,
    rankTrack: `${RANK_MIN_WIDTH}px`,
  })
  const label = [row.benchLabel, row.difficultyName].filter(Boolean).join(' · ')

  return (
    <div className="space-y-1">
      <div className="sticky left-0 w-fit flex items-center gap-2">
        <span className="text-xs font-medium"
          style={{ color: row.color ? `color-mix(in srgb, ${row.color}, white)` : undefined }}>
          {label}
        </span>
        <button type="button" title="Rank column settings" aria-label={`Rank column settings for ${label}`}
          className="rounded p-1 text-secondary hover:text-primary hover:bg-surface-2"
          onClick={() => setShowSettings(true)}>
          <Settings2 size={16} />
        </button>
      </div>
      <CompactBenchmarkHeader template={template} columns={columns} visibleRanks={visibility.visibleRanks} />
      <div className="grid gap-1" style={{ gridTemplateColumns: template }}>
        <BenchmarkScenarioRow
          s={row.scenario}
          g={row.group}
          si={0}
          showTargetCol={columns.showTargetCol}
          showHistoryCol={columns.showHistoryCol}
          threshold={threshold}
          mode={mode}
          settings={settings}
          ranks={row.ranks}
          visibleRankIndices={visibility.visibleRankIndices}
          energy={null}
          playCount={playCountFor(playCounts, row.scenario.name)}
          // The row knows its scenario's thresholds but not its
          // benchmark's rank ladder, so bind that here.
          handleContextMenu={(e, name, thresholds) =>
            actions.handleContextMenu(e, name, thresholds, row.ranks)}
          openHistory={(name, thresholds) =>
            actions.openHistory(name, thresholds, row.ranks)}
          openInSessions={actions.openInSessions}
        />
      </div>
      {showSettings && (
        <Modal isOpen onClose={() => setShowSettings(false)} title={`Rank columns · ${label}`} width="600px" height="auto">
          <div className="p-4 space-y-4">
            <p className="text-sm text-secondary">
              These settings also apply in Benchmarks. Train checks only the scenarios played in the selected period.
            </p>
            <RankVisibilityControls {...visibility} />
          </div>
        </Modal>
      )}
    </div>
  )
}
