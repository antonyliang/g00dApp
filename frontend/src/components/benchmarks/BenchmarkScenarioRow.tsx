import { ChartLine } from 'lucide-react'
import { Fragment, type MouseEvent, type ReactNode } from 'react'
import { computeTarget, parseTargetMode, type TargetMode } from '../../lib/benchmarks/target'
import { cellFill, computeFillColor } from '../../lib/benchmarks/ui'
import { MISSING_STR } from '../../lib/constants'
import { formatNumber } from '../../lib/utils'
import type { EnergyResult } from '../../lib/benchmarks/rankInput'
import type { ProgressGroup, ProgressScenario, RankDef } from '../../types/ipc'
import { EnergyCell } from './EnergyCell'

type BenchmarkScenarioRowProps = {
  s: ProgressScenario
  g: ProgressGroup
  si: number
  showTargetCol: boolean
  showHistoryCol: boolean
  /** Threshold fraction (e.g. 0.95) applied to the high score. */
  threshold: number
  mode?: TargetMode
  settings: any
  ranks: RankDef[]
  visibleRankIndices: number[]
  /** The benchmark's energies, or null to leave out the energy column. */
  energy: EnergyResult | null
  /** The group's position among all of the benchmark's groups. */
  groupIndex?: number
  playCount: number | null
  handleContextMenu: (e: MouseEvent, scenario: string, thresholds: number[]) => void
  openHistory: (scenario: string, thresholds: number[]) => void
  playButton?: ReactNode
  openScenario: (scenario: string) => void
}

export function BenchmarkScenarioRow({
  s, g, si,
  showTargetCol, showHistoryCol,
  threshold,
  settings,
  mode = parseTargetMode(settings?.scenarioNotes?.[s.name]?.formula),
  ranks, visibleRankIndices,
  energy, groupIndex = 0,
  playCount,
  handleContextMenu, openHistory, openScenario, playButton
}: BenchmarkScenarioRowProps) {
  const sName = s.name
  const maxes: number[] = s.thresholds
  const score = s.score
  const targetValue = score != null ? computeTarget(mode, score, threshold) : null
  const rankColor = computeFillColor(score, maxes, ranks)

  return (
    <Fragment>
      <div
        className="text-[13px] text-primary truncate flex items-center cursor-[context-menu]"
        onContextMenu={(e) => handleContextMenu(e, sName, s.thresholds)}
      >
        {playButton}
        <div className="w-1 h-3 rounded-full mr-2 flex-shrink-0" style={{ backgroundColor: rankColor }} />
        <button
          type="button"
          data-scenario-name
          title={sName}
          className="truncate text-left hover:text-accent"
          onClick={() => openScenario(sName)}
        >
          {sName}
        </button>
      </div>
      <div />
      {showTargetCol && (
        <div
          className={`text-[12px] ${mode === 'decay' ? 'text-accent' : 'text-primary'} flex items-center justify-center`}
          title={`${mode === 'decay' ? 'Gauntlet (decay)' : 'Raw'} · ${formatNumber(threshold * 100)}% · PB ${formatNumber(score)}`}
        >
          {targetValue != null ? formatNumber(targetValue) : MISSING_STR}
        </div>
      )}
      {showHistoryCol && (
        <div className="flex items-center justify-center">
          <button
            className="p-1 rounded hover:bg-surface-3 border border-transparent hover:border-primary"
            title="Last 10 Scores"
            onClick={() => openHistory(sName, s.thresholds)}
            aria-label={`History for ${sName}`}
          >
            <ChartLine size={16} />
          </button>
        </div>
      )}
      <div />
      <div className="text-[12px] text-secondary flex items-center">{playCount ?? MISSING_STR}</div>
      <div className="text-[12px] text-primary flex items-center">{formatNumber(score)}</div>
      {visibleRankIndices.map((ri) => {
        const r = ranks[ri]
        const fill = cellFill(ri, score, maxes)
        const value = maxes?.[ri + 1]
        return (
          <div key={r.name + ri} className="text-[12px] text-center px-4 rounded relative overflow-hidden flex items-center justify-center bg-surface-2">
            <div className="absolute inset-y-0 left-0 rounded-l transition-all duration-150" style={{ width: `${Math.round(fill * 100)}%`, background: rankColor }} />
            <span className="relative z-10 font-bold py-1 text-white"
              style={{ textShadow: '-1px 0 #000, 1px 0 #000, 0 -1px #000, 0 1px #000' }}>
              {value != null ? formatNumber(value) : MISSING_STR}
            </span>
          </div>
        )
      })}
      {energy && (
        <EnergyCell group={energy.groups[groupIndex]} levels={energy.levels} ranks={ranks} scenarioIndex={si} scenarioCount={g.scenarios.length} />
      )}
    </Fragment>
  )
}
