import { useBenchmarkRowActions } from '../../hooks/useBenchmarkRowActions'
import { useNavigate } from 'react-router-dom'
import { scenariosScenarioPath } from '../../lib/routes'
import { Settings2 } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { useBenchmarkVisibility } from '../../hooks/useBenchmarkVisibility'
import { usePageState } from '../../hooks/usePageState'
import { useResizableScenarioColumn } from '../../hooks/useResizableScenarioColumn'
import { useScenarioPlayCounts } from '../../hooks/useScenarioPlayCounts'
import { useScrollInteraction } from '../../hooks/useScrollInteraction'
import { benchmarkColumnsTemplate, benchmarkExcludeLeftWidth, type BenchmarkColumnFlags } from '../../lib/benchmarks/columns'
import type { BenchmarkStanding } from '../../lib/benchmarks/standing'
import { MISSING_STR } from '../../lib/constants'
import { normalizePlayCounts, playCountFor } from '../../lib/utils'
import type { BenchmarkProgress as ProgressModel } from '../../types/ipc'
import { Modal } from '../shared/Modal'
import { ThresholdDropdown } from '../shared/ThresholdDropdown'
import { Toggle } from '../shared/Toggle'
import { BenchmarkControls } from './BenchmarkControls'
import { BenchmarkProgressHeader } from './BenchmarkProgressHeader'
import { BenchmarkScenarioRow } from './BenchmarkScenarioRow'
import { BenchmarkStandingSummary } from './BenchmarkStandingSummary'
import { VerticalLabel } from './VerticalLabel'

type BenchmarkProgressProps = {
  progress: ProgressModel
  /** The rank and energies that go with `progress`. */
  standing: BenchmarkStanding
  /**
   * The difficulty's `kovaaksBenchmarkId`, keying the rank-column preferences
   * (shown/hidden ranks, auto-hide) to this benchmark. Without it they are
   * shared page-wide.
   */
  benchmarkId?: number
}

export function BenchmarkProgress({
  progress,
  standing,
  benchmarkId,
}: BenchmarkProgressProps) {
  const rankDefs = progress?.ranks || []
  const categories = progress?.categories || []

  const containerRef = useRef<HTMLDivElement | null>(null)

  const [threshold, setThreshold] = usePageState<number>('bench:progress:threshold', 0.95)
  const { settings, actions, overlays } = useBenchmarkRowActions(threshold)
  const navigate = useNavigate()
  const openHistory = (scenario: string, thresholds: number[]) => actions.openHistory(scenario, thresholds, rankDefs)
  const handleContextMenu = (event: React.MouseEvent, scenario: string, thresholds: number[]) => actions.handleContextMenu(event, scenario, thresholds, rankDefs)

  const { scenarioWidth, onHandleMouseDown, resetWidth } = useResizableScenarioColumn(
    containerRef, categories, `benchmark:${benchmarkId ?? 'default'}:scenarioWidth`,
  )

  const [hScrollEnabled, setHScrollEnabled] = usePageState<boolean>('bench:progress:horizontalScroll', false)
  const [showSettings, setShowSettings] = useState(false)

  const [showTargetCol, setShowTargetCol] = usePageState<boolean>('bench:progress:showTargetCol', true)
  const [showHistoryCol, setShowHistoryCol] = usePageState<boolean>('bench:progress:showHistoryCol', true)

  const playCounts = useScenarioPlayCounts()
  const playCountMap = useMemo(() => normalizePlayCounts(playCounts), [playCounts])

  const {
    autoHideCleared, setAutoHideCleared,
    visibleRankCount, setVisibleRankCount,
    manuallyHidden, toggleManualRank, resetManual,
    autoHidden,
    visibleRankIndices,
    visibleRanks
  } = useBenchmarkVisibility(progress, benchmarkId)

  const hasEnergy = standing.energy != null

  // One flags object for the geometry, the header cells and the rows, so the
  // positional grid cannot drift out of step with its track list.
  const columnFlags = useMemo<BenchmarkColumnFlags>(() => ({
    showTargetCol,
    showHistoryCol,
  }), [showTargetCol, showHistoryCol])

  const columnArgs = {
    ...columnFlags,
    scenarioWidth,
    visibleRankCount: visibleRankIndices.length,
    hasEnergy,
  }
  const dynamicColumns = benchmarkColumnsTemplate(columnArgs)
  const excludeLeftWidth = benchmarkExcludeLeftWidth(columnArgs)

  useScrollInteraction(containerRef, {
    drag: true,
    wheelToHorizontal: hScrollEnabled,
    excludeLeftWidth,
  })

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3 items-center justify-between text-sm text-primary">
        <BenchmarkStandingSummary standing={standing} benchmarkProgress={progress.benchmarkProgress} />
        <div className="flex flex-wrap items-center gap-3">
          <Toggle size="sm" label="Horizontal scroll" checked={hScrollEnabled} onChange={setHScrollEnabled} />
          {showTargetCol && (
            <ThresholdDropdown value={threshold} onChange={setThreshold} />
          )}
          <button
            className="p-1 rounded hover:bg-surface-3 text-primary"
            onClick={() => setShowSettings(true)}
            title="Rank column settings"
          >
            <Settings2 size={18} />
          </button>
        </div>
      </div>

      <div className="overflow-x-auto" ref={containerRef}>
        <div className="min-w-max">
          <BenchmarkProgressHeader
            dynamicColumns={dynamicColumns}
            scenarioWidth={scenarioWidth}
            onHandleMouseDown={onHandleMouseDown}
            resetWidth={resetWidth}
            columns={columnFlags}
            visibleRanks={visibleRanks}
            hasEnergy={hasEnergy}
          />

          {categories.map((category, ci) => {
            const firstGroup = categories.slice(0, ci).reduce((count, c) => count + c.groups.length, 0)
            return (
              <div key={category.name} className="border border-primary rounded bg-surface-3 overflow-hidden mt-3 flex">
                <div className="w-8 px-1 py-2 flex items-center justify-center">
                  <VerticalLabel name={category.name} color={category.color} />
                </div>
                <div className="flex-1 p-2 space-y-3">
                  {category.groups.map((g, gi) => (
                    <div key={gi} className="flex gap-2">
                      <div className="w-6 pr-2 flex items-center justify-center flex-shrink-0">
                        <VerticalLabel name={g.name} color={g.color} placeholder={MISSING_STR} />
                      </div>
                      <div className="flex-1 min-w-max content-center">
                        <div className="grid gap-1" style={{ gridTemplateColumns: dynamicColumns }}>
                          {g.scenarios.map((s, si) => (
                            <BenchmarkScenarioRow
                              key={s.name}
                              s={s}
                              g={g}
                              si={si}
                              showTargetCol={showTargetCol}
                              showHistoryCol={showHistoryCol}
                              threshold={threshold}
                              settings={settings}
                              ranks={rankDefs}
                              visibleRankIndices={visibleRankIndices}
                              energy={standing.energy}
                              groupIndex={firstGroup + gi}
                              playCount={playCountFor(playCountMap, s.name) || null}
                              handleContextMenu={handleContextMenu}
                              openHistory={openHistory}
                              openScenario={name => navigate(scenariosScenarioPath(name))}
                            />
                          ))}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      </div>

      <Modal isOpen={showSettings} onClose={() => setShowSettings(false)} title="View Settings" width="600px" height="auto">
        <div className="p-4">
          <BenchmarkControls
            rankDefs={rankDefs}
            autoHideCleared={autoHideCleared}
            setAutoHideCleared={setAutoHideCleared}
            visibleRankCount={visibleRankCount}
            setVisibleRankCount={setVisibleRankCount}
            manuallyHidden={manuallyHidden}
            toggleManualRank={toggleManualRank}
            resetManual={resetManual}
            autoHidden={autoHidden}
            showTargetCol={showTargetCol}
            setShowTargetCol={setShowTargetCol}
            showHistoryCol={showHistoryCol}
            setShowHistoryCol={setShowHistoryCol}
          />
        </div>
      </Modal>

      {overlays}
    </div>
  )
}
