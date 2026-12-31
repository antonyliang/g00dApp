import { ChartLine } from 'lucide-react'
import { Fragment, type MouseEvent } from 'react'
import { computeTarget, parseTargetMode } from '../../lib/benchmarks/target'
import { computeFillColor } from '../../lib/benchmarks/ui'
import { MISSING_STR } from '../../lib/constants'
import { formatNumber } from '../../lib/utils'
import type { EnergyResult } from '../../lib/benchmarks/rankInput'
import type { ProgressGroup, ProgressScenario, RankDef, Settings } from '../../types/ipc'
import { EnergyCell } from './EnergyCell'
import { RankCell } from './RankCell'

type BenchmarkScenarioRowProps = {
  s: ProgressScenario
  g: ProgressGroup
  si: number
  showHistoryCol: boolean
  /** Threshold fraction (e.g. 0.95) applied to the high score. */
  threshold?: number
  settings?: Settings | null
  ranks: RankDef[]
  visibleRankIndices: number[]
  /** The benchmark's energies, or null to leave out the energy column. */
  energy: EnergyResult | null
  /** The group's position among all of the benchmark's groups. */
  groupIndex?: number
  playCount: number | null
  handleContextMenu: (e: MouseEvent, scenario: string, thresholds: number[]) => void
  openHistory: (scenario: string, thresholds: number[]) => void
  openScenario: (scenario: string) => void
}

export function BenchmarkScenarioRow({
  s, g, si,
  showHistoryCol,
  threshold,
  settings,
  ranks, visibleRankIndices,
  energy, groupIndex = 0,
  playCount,
  handleContextMenu, openHistory, openScenario
}: BenchmarkScenarioRowProps) {
  const sName = s.name
  const score = s.score
  const mode = threshold == null ? null : parseTargetMode(settings?.scenarioNotes?.[sName]?.formula)
  const targetValue = score != null && mode && threshold != null ? computeTarget(mode, score, threshold) : null
  const rankColor = computeFillColor(score, s.thresholds, ranks)

  return (
    <Fragment>
      <div
        className="text-[13px] text-primary truncate flex items-center cursor-[context-menu]"
        onContextMenu={(e) => handleContextMenu(e, sName, s.thresholds)}
      >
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
      {threshold != null && (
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
      {visibleRankIndices.map(ri => (
        <RankCell key={ranks[ri].name + ri} index={ri} score={score} thresholds={s.thresholds} ranks={ranks} value="outlined" />
      ))}
      {energy && (
        <EnergyCell group={energy.groups[groupIndex]} levels={energy.levels} ranks={ranks} scenarioIndex={si} scenarioCount={g.scenarios.length} />
      )}
    </Fragment>
  )
}
