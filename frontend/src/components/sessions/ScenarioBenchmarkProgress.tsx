import { useMemo, useRef } from 'react'
import { usePageState } from '../../hooks/usePageState'
import { useScrollInteraction } from '../../hooks/useScrollInteraction'
import { useResizableScenarioColumn } from '../../hooks/useResizableScenarioColumn'
import { PADDING_COL_WIDTH, RANK_MIN_WIDTH, SCORE_COL_WIDTH } from '../../lib/benchmarks/layout'
import { findScenarioInProgress } from '../../lib/benchmarks/progress'
import { formatNumber } from '../../lib/utils'
import type { Benchmark, BenchmarkProgress } from '../../types/ipc'
import { RankCell } from '../benchmarks/RankCell'
import { ScenarioResizeHandle } from '../benchmarks/ScenarioResizeHandle'
import { InfoBox } from '../shared/InfoBox'
import { Loading } from '../shared/Loading'
import { Toggle } from '../shared/Toggle'

type ScenarioBenchmarkProgressProps = {
  bench?: Benchmark | null
  progress?: BenchmarkProgress | null
  scenarioName: string
  selectedBenchId?: string | null
  loading?: boolean
  error?: string | null
}

export function ScenarioBenchmarkProgress({
  bench,
  progress,
  scenarioName,
  selectedBenchId = null,
  loading = false,
  error = null,
}: ScenarioBenchmarkProgressProps) {
  // Locate scenario progress in the opened benchmark progress payload
  const scenario = useMemo(() => findScenarioInProgress(progress, scenarioName), [progress, scenarioName])

  // Rank definitions from difficulty/progress (same as BenchmarkProgress)
  const ranks = useMemo(() => (progress?.ranks || []), [progress])

  const containerRef = useRef<HTMLDivElement | null>(null)

  // Resizable scenario column + dynamic grid columns
  const { scenarioWidth, onHandleMouseDown, resetWidth } = useResizableScenarioColumn(
    containerRef, !loading && !error && scenario ? scenarioName : '', `sessions:${selectedBenchId}:scenarioWidth`,
  )
  // Columns: Scenario | Pad | Score | Rank1..N (each rank flexible)
  const dynamicColumns = useMemo(() => {
    const rankTracks = ranks.map(() => `minmax(${RANK_MIN_WIDTH}px,1fr)`).join(' ')
    return `${Math.round(scenarioWidth)}px ${PADDING_COL_WIDTH}px ${SCORE_COL_WIDTH}px ${rankTracks}`
  }, [scenarioWidth, ranks.length])

  // Drag-to-scroll always on; wheel → horizontal mapping gated by toggle and only active
  // when cursor is right of the scenario/pad/score columns.
  const [hScrollEnabled, setHScrollEnabled] = usePageState<boolean>('sessions:scenario-progress:horizontalScroll', true)
  useScrollInteraction(containerRef, {
    drag: true,
    wheelToHorizontal: hScrollEnabled,
    excludeLeftWidth: scenarioWidth + PADDING_COL_WIDTH + SCORE_COL_WIDTH,
  })

  const infoContent = (
    <div className="h-full overflow-y-auto text-sm text-primary px-3 pt-2">
      <div>
        <div className="mb-2">Shows your progress towards benchmark ranks for the currently selected scenario. This follows the benchmark you have open on the Benchmarks page.</div>
        <ul className="list-disc pl-5 text-secondary">
          <li>Open a benchmark in the Benchmarks tab to display its progress here.</li>
          <li>If this scenario isn’t part of the opened benchmark, an info message is shown.</li>
        </ul>
      </div>
    </div>
  )

  const label = 'text-[11px] uppercase tracking-wide'
  const table = scenario && (
    <div className="w-full h-full flex items-center">
      <div className="grid gap-1 w-full" style={{ gridTemplateColumns: dynamicColumns }}>
        <div className={`${label} text-secondary relative select-none`} style={{ width: scenarioWidth }}>
          <span>Scenario</span>
          <ScenarioResizeHandle onMouseDown={onHandleMouseDown} onReset={resetWidth} />
        </div>
        <div />
        <div className={`${label} text-secondary`}>Score</div>
        {ranks.map(r => (
          <div key={r.name} className={`${label} text-center`} style={{ color: r.color || 'var(--text-secondary)' }}>{r.name}</div>
        ))}
        <div className="text-[13px] text-primary flex items-center">
          <span data-scenario-name className="truncate" title={scenarioName}>{scenarioName}</span>
        </div>
        <div />
        <div className="text-[12px] text-primary flex items-center">{formatNumber(scenario.score)}</div>
        {ranks.map((r, i) => (
          <RankCell key={r.name + i} index={i} score={scenario.score} thresholds={scenario.thresholds} ranks={ranks} />
        ))}
      </div>
    </div>
  )

  return (
    <InfoBox
      title="Benchmark progress for this scenario"
      id="sessions:scenario-benchmark-progress"
      height={110}
      info={infoContent}
      headerControls={<Toggle size="sm" label="Horizontal scroll" checked={hScrollEnabled} onChange={setHScrollEnabled} />}
    >
      <div className="h-full overflow-x-auto px-3 py-1" ref={containerRef}>
        {loading ? <Loading />
          : error ? <Notice className="text-red-400">{error}</Notice>
          : !bench || !progress ? <Notice>Open a benchmark in “Benchmarks” to see progress for this scenario here.</Notice>
          : table || <Notice>This scenario isn't part of the opened benchmark.</Notice>}
      </div>
    </InfoBox>
  )
}

function Notice({ children, className = 'text-secondary' }: { children: string; className?: string }) {
  return <div className={`h-full flex items-center justify-center text-sm ${className}`}>{children}</div>
}
