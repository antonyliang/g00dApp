import { Settings2 } from 'lucide-react'
import { memo, useMemo, useRef, useState } from 'react'
import { useBenchmarkVisibility } from '../../hooks/useBenchmarkVisibility'
import { INLINE_SCENARIO_COL_WIDTH, RANK_MIN_WIDTH } from '../../lib/benchmarks/layout'
import { RankVisibilityControls } from '../benchmarks/BenchmarkControls'
import { Modal } from '../shared/Modal'
import type { BenchmarkRowActions } from '../../hooks/useBenchmarkRowActions'
import { useFittedScenarioWidth } from '../../hooks/useResizableScenarioColumn'
import { benchmarkColumnsTemplate, type BenchmarkColumnFlags } from '../../lib/benchmarks/columns'
import type { BenchmarkRowRef } from '../../lib/trainer/benchmarkRefs'
import { BenchmarkHeaderCells } from '../benchmarks/BenchmarkHeaderCells'
import { BenchmarkScenarioRow } from '../benchmarks/BenchmarkScenarioRow'
import type { Settings } from '../../types/ipc'

type InlineBenchmarkRowsProps = {
  /** All menu rows, or the matches for one untracked scenario. */
  refs: readonly BenchmarkRowRef[]
  columns: BenchmarkColumnFlags
  activeKey?: string
  /** App settings, for the per-scenario target formula. Fetched once per page. */
  settings: Settings | null
  /** Play counts keyed by `normalizeScenarioKey`. */
  playCounts: Map<string, number>
  /** Target fraction of the high score, e.g. 0.95. */
  threshold: number
  actions: BenchmarkRowActions
}

export const InlineBenchmarkRows = memo(function InlineBenchmarkRows({ refs, ...props }: InlineBenchmarkRowsProps) {
  const container = useRef<HTMLDivElement>(null)
  const fitted = useFittedScenarioWidth(props.activeKey == null ? null : container, refs)
  const scenarioWidth = props.activeKey == null ? INLINE_SCENARIO_COL_WIDTH : fitted
  const groups = useMemo(() => {
    const byDifficulty = new Map<number, BenchmarkRowRef[]>()
    for (const row of refs) {
      const group = byDifficulty.get(row.benchmarkId)
      if (group) group.push(row)
      else byDifficulty.set(row.benchmarkId, [row])
    }
    return Array.from(byDifficulty.values())
  }, [refs])
  if (!groups.length) return null
  return (
    <div ref={container} className="mt-3 p-2 rounded bg-surface-3 space-y-3">
      {groups.map(rows => <BenchmarkGroup key={rows[0].benchmarkId} refs={rows} scenarioWidth={scenarioWidth} {...props} />)}
    </div>
  )
})

// Each difficulty has its own visibility preferences. Keep the tracks fixed
// so hiding a rank also shrinks the scrollable width without shifting Score.
function BenchmarkGroup({
  refs, columns, activeKey, scenarioWidth, settings, playCounts, threshold, actions,
}: InlineBenchmarkRowsProps & { scenarioWidth: number }) {
  const first = refs[0]
  const [showSettings, setShowSettings] = useState(false)
  const visibility = useBenchmarkVisibility(first.filteredProgress, first.benchmarkId)
  const template = benchmarkColumnsTemplate({
    ...columns,
    scenarioWidth,
    visibleRankCount: visibility.visibleRankIndices.length,
    hasEnergy: false,
    rankTrack: `${RANK_MIN_WIDTH}px`,
  })
  const label = [first.benchLabel, first.difficultyName].filter(Boolean).join(' · ')

  return (
    <div className="space-y-1">
      <div className="sticky left-0 w-fit flex items-center gap-2">
        <span className="text-xs font-medium"
          style={{ color: first.color ? `color-mix(in srgb, ${first.color}, white)` : undefined }}>
          {label}
        </span>
        <button type="button" title="Rank column settings" aria-label={`Rank column settings for ${label}`}
          className="rounded p-1 text-secondary hover:text-primary hover:bg-surface-2"
          onClick={() => setShowSettings(true)}>
          <Settings2 size={16} />
        </button>
      </div>
      <div className="grid gap-1" style={{ gridTemplateColumns: template }}>
        <BenchmarkHeaderCells columns={columns} visibleRanks={visibility.visibleRanks} hasEnergy={false} />
      </div>
      {refs.map(row => (
        <div key={row.key} aria-current={activeKey === row.scenarioKey || undefined}
          className="training-rank-row grid gap-1 py-1 rounded"
          style={{ gridTemplateColumns: template }}>
          <BenchmarkScenarioRow
            s={row.scenario}
            g={row.group}
            si={0}
            showTargetCol={columns.showTargetCol}
            showHistoryCol={columns.showHistoryCol}
            threshold={threshold}
            settings={settings}
            ranks={row.ranks}
            visibleRankIndices={visibility.visibleRankIndices}
            energy={null}
            playCount={playCounts.get(row.scenarioKey) || null}
            // The row knows its scenario's thresholds but not its
            // benchmark's rank ladder, so bind that here.
            handleContextMenu={(e, name, thresholds) =>
              actions.handleContextMenu(e, name, thresholds, row.ranks)}
            openHistory={(name, thresholds) =>
              actions.openHistory(name, thresholds, row.ranks)}
            openScenario={actions.openInSessions}
          />
        </div>
      ))}
      {showSettings && (
        <Modal isOpen onClose={() => setShowSettings(false)} title={`Rank columns · ${label}`} width="600px" height="auto">
          <div className="p-4 space-y-4">
            <p className="text-sm text-secondary">
              These settings also apply in Benchmarks. Auto-hide checks {activeKey != null ? 'the scenarios in this menu' : 'scenarios played in the current session'}.
            </p>
            <RankVisibilityControls {...visibility} />
          </div>
        </Modal>
      )}
    </div>
  )
}
