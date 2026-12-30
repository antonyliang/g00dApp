import { useBenchmarkRowActions } from '../../hooks/useBenchmarkRowActions'
import { useNavigate } from 'react-router-dom'
import { useScenarioLaunch } from '../../hooks/useScenarioLaunch'
import { scenariosScenarioPath } from '../../lib/routes'
import { Play, Settings2 } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { useBenchmarkColumns } from '../../hooks/useBenchmarkColumns'
import { useBenchmarkVisibility } from '../../hooks/useBenchmarkVisibility'
import { usePageState } from '../../hooks/usePageState'
import { useResizableScenarioColumn } from '../../hooks/useResizableScenarioColumn'
import { useScenarioPlayCounts } from '../../hooks/useScenarioPlayCounts'
import { useScrollInteraction } from '../../hooks/useScrollInteraction'
import type { BenchmarkColumnFlags } from '../../lib/benchmarks/columns'
import type { BenchmarkStanding } from '../../lib/benchmarks/standing'
import { MISSING_STR } from '../../lib/constants'
import { normalizePlayCounts, playCountFor } from '../../lib/utils'
import type { BenchmarkProgress as ProgressModel } from '../../types/ipc'
import { Dropdown } from '../shared/Dropdown'
import { Modal } from '../shared/Modal'
import { Toggle } from '../shared/Toggle'
import { BenchmarkControls } from './BenchmarkControls'
import { BenchmarkProgressHeader } from './BenchmarkProgressHeader'
import { BenchmarkScenarioRow } from './BenchmarkScenarioRow'
import { BenchmarkStandingSummary } from './BenchmarkStandingSummary'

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

const THRESHOLD_OPTIONS = [
  { label: '95%', value: '0.95' },
  { label: '90%', value: '0.9' },
  { label: '85%', value: '0.85' },
]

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
  const { launching, play, launchError } = useScenarioLaunch()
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

  const { dynamicColumns, excludeLeftWidth } = useBenchmarkColumns({
    ...columnFlags,
    scenarioWidth,
    visibleRankCount: visibleRankIndices.length,
    hasEnergy,
  })

  useScrollInteraction(containerRef, {
    drag: true,
    wheelToHorizontal: hScrollEnabled,
    excludeLeftWidth,
  })

  return (
    <div className="space-y-4">
      {launchError}
      <div className="flex flex-wrap gap-3 items-center justify-between text-sm text-primary">
        <BenchmarkStandingSummary standing={standing} benchmarkProgress={progress.benchmarkProgress} />
        <div className="flex flex-wrap items-center gap-3">
          <Toggle size="sm" label="Horizontal scroll" checked={hScrollEnabled} onChange={setHScrollEnabled} />
          {showTargetCol && (
            <Dropdown
              size="sm"
              label="Threshold"
              ariaLabel="Threshold"
              value={String(threshold)}
              onChange={(v) => setThreshold(Number(v))}
              options={THRESHOLD_OPTIONS}
            />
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

      {categories && (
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

            {categories.map(({ name: catName, color: catColor, groups }, ci) => {
              const firstGroup = categories.slice(0, ci).reduce((count, c) => count + c.groups.length, 0)
              const ranks = rankDefs
              const displayCatColor = catColor ? `color-mix(in srgb, ${catColor}, white)` : 'var(--text-primary)'

              return (
                <div key={catName} className="border border-primary rounded bg-surface-3 overflow-hidden mt-3">
                  <div className="flex">
                    <div className="w-8 px-1 py-2 flex items-center justify-center">
                      <span
                        className="font-bold tracking-wide text-[11px]"
                        style={{
                          color: displayCatColor,
                          writingMode: 'vertical-rl',
                          transform: 'rotate(180deg)'
                        }}
                      >
                        {catName}
                      </span>
                    </div>
                    <div className="flex-1 p-2 space-y-3">
                      {groups.map((g, gi) => {
                        const displaySubColor = g.color ? `color-mix(in srgb, ${g.color}, white)` : 'var(--text-primary)'
                        return (
                          <div key={gi} className="flex gap-2">
                            <div className="w-6 pr-2 flex items-center justify-center flex-shrink-0">
                              {g.name ? (
                                <span
                                  className="font-bold tracking-wide text-[11px]"
                                  style={{
                                    color: displaySubColor,
                                    writingMode: 'vertical-rl',
                                    transform: 'rotate(180deg)'
                                  }}
                                >
                                  {g.name}
                                </span>
                              ) : (
                                <span className="text-secondary text-[10px]" style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}>{MISSING_STR}</span>
                              )}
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
                                    ranks={ranks}
                                    visibleRankIndices={visibleRankIndices}
                                    energy={standing.energy}
                                    groupIndex={firstGroup + gi}
                                    playCount={playCountFor(playCountMap, s.name) || null}
                                    handleContextMenu={handleContextMenu}
                                    openHistory={openHistory}
                                    openScenario={name => navigate(scenariosScenarioPath(name))}
                                    playButton={
                                      <button type="button" aria-label={`Play ${s.name} in KovaaK’s`}
                                        title="Play in challenge mode" disabled={launching !== null}
                                        onClick={() => play(s.name)}
                                        className="mr-2 inline-flex shrink-0 items-center gap-1 rounded-md bg-[var(--shell-accent)] px-2 py-1 text-xs font-semibold text-[var(--shell-on-accent)] hover:brightness-105 disabled:opacity-50">
                                        <Play size={12} fill="currentColor" />Play
                                      </button>
                                    }
                                  />
                                ))}
                              </div>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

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
