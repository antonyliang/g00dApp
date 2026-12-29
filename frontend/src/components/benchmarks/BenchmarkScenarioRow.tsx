import { ChartLine, NotebookPen } from 'lucide-react'
import { Fragment, type MouseEvent } from 'react'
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
  compactMode: boolean
  showNotesCol: boolean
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
  playCount: number
  handleContextMenu: (e: MouseEvent, scenario: string, thresholds: number[]) => void
  openNotes: (scenario: string) => void
  openHistory: (scenario: string, thresholds: number[]) => void
  openInSessions: (scenario: string) => void
}

export function BenchmarkScenarioRow({
  s, g, si,
  compactMode,
  showNotesCol, showTargetCol, showHistoryCol,
  threshold,
  settings,
  mode = parseTargetMode(settings?.scenarioNotes?.[s.name]?.formula),
  ranks, visibleRankIndices,
  energy, groupIndex = 0,
  playCount,
  handleContextMenu, openNotes, openHistory, openInSessions
}: BenchmarkScenarioRowProps) {
  const sName = s.name
  const maxes: number[] = s.thresholds
  const score = s.score
  const targetValue = score != null ? computeTarget(mode, score, threshold) : null
  const rankColor = computeFillColor(score, maxes, ranks)

  return (
    <Fragment>
      <div
        className={`${compactMode ? 'text-[11px]' : 'text-[13px]'} text-primary truncate flex items-center cursor-[context-menu]`}
        onContextMenu={(e) => handleContextMenu(e, sName, s.thresholds)}
      >
        <div className="w-1 h-3 rounded-full mr-2 flex-shrink-0" style={{ backgroundColor: rankColor }} />
        <button
          type="button"
          className="truncate text-left hover:text-accent"
          onClick={() => openInSessions(sName)}
        >
          {sName}
        </button>
      </div>
      <div />
      {showNotesCol && (
        <div className="flex items-center justify-center">
          <button
            className={`${compactMode ? 'p-0.5' : 'p-1'} rounded hover:bg-surface-3 border border-transparent hover:border-primary ${settings?.scenarioNotes?.[sName]?.notes ? 'text-accent' : 'text-secondary'}`}
            title="Notes & Sensitivity"
            onClick={() => openNotes(sName)}
            aria-label={`Notes for ${sName}`}
          >
            <NotebookPen size={compactMode ? 14 : 16} />
          </button>
        </div>
      )}
      {showTargetCol && (
        <div
          className={`${compactMode ? 'text-[10px]' : 'text-[12px]'} ${mode === 'decay' ? 'text-accent' : 'text-primary'} flex items-center justify-center`}
          title={`${mode === 'decay' ? 'Gauntlet (decay)' : 'Raw'} · ${formatNumber(threshold * 100)}% · PB ${formatNumber(score)}`}
        >
          {targetValue != null ? formatNumber(targetValue) : MISSING_STR}
        </div>
      )}
      {showHistoryCol && (
        <div className="flex items-center justify-center">
          <button
            className={`${compactMode ? 'p-0.5' : 'p-1'} rounded hover:bg-surface-3 border border-transparent hover:border-primary`}
            title="Last 10 Scores"
            onClick={() => openHistory(sName, s.thresholds)}
            aria-label={`History for ${sName}`}
          >
            <ChartLine size={compactMode ? 14 : 16} />
          </button>
        </div>
      )}
      <div />
      <div className={`${compactMode ? 'text-[10px]' : 'text-[12px]'} text-secondary flex items-center`}>{playCount || MISSING_STR}</div>
      <div className={`${compactMode ? 'text-[10px]' : 'text-[12px]'} text-primary flex items-center`}>{formatNumber(score)}</div>
      {visibleRankIndices.map((ri) => {
        const r = ranks[ri]
        const fill = cellFill(ri, score, maxes)
        const fillColor = computeFillColor(score, maxes, ranks)
        const value = maxes?.[ri + 1]
        return (
          <div key={r.name + ri} className={`${compactMode ? 'text-[10px]' : 'text-[12px]'} text-center px-4 rounded relative overflow-hidden flex items-center justify-center bg-surface-2`}>
            <div className="absolute inset-y-0 left-0 rounded-l transition-all duration-150" style={{ width: `${Math.round(fill * 100)}%`, background: fillColor }} />
            <span className={`relative z-10 w-full h-full font-bold ${compactMode ? 'py-0' : 'py-1'} flex items-center justify-center`} style={{ background: "radial-gradient(circle, var(--shadow-secondary), rgba(0, 0, 0, 0))" }}>{value != null ? formatNumber(value) : MISSING_STR}</span>
          </div>
        )
      })}
      {energy && (
        <EnergyCell group={energy.groups[groupIndex]} levels={energy.levels} ranks={ranks} scenarioIndex={si} scenarioCount={g.scenarios.length} />
      )}
    </Fragment>
  )
}
