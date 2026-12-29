import { useMemo, type ReactNode } from 'react';
import { usePageState } from '../../hooks/usePageState';
import { useScenarioRankOverlay } from '../../hooks/useScenarioRankOverlay';
import { computeSessionAverages, groupByScenario, type MetricsSeries } from '../../lib/analysis/metrics';
import { getScenarioName } from '../../lib/utils';
import type { Session } from '../../types/domain';
import type { ScenarioRecord } from '../../types/ipc';
import { Toggle } from '../shared/Toggle';
import { PlayWindowDropdown, sliceMetricsWindow, type PlayWindow } from './playWindow';
import { SessionMetricsChart } from './SessionMetricsChart';

const PANEL_HEIGHT = 560
const EMPTY: MetricsSeries = { score: [], acc: [], ttk: [] }

type ScenarioMetricsPanelProps = {
  scenarioName: string
  /** All runs across all sessions (newest-first). */
  items: ScenarioRecord[]
  /** Provide to enable the per-session average ("sessions") mode. */
  sessions?: Session[]
  mode?: 'scenarios' | 'sessions'
  title: string
  info: ReactNode
  storageKeyPrefix: string
  /** Optional controls rendered above the chart (e.g. a scenario picker). */
  selector?: ReactNode
  modalControls?: ReactNode
  /**
   * Controlled play-window. When provided, the panel uses this value (and reports
   * changes via onPlayWindowChange) instead of its own page-scoped state — letting
   * sibling tabs (e.g. Sessions' Overview + Progress all) share a single window.
   */
  playWindow?: PlayWindow
  onPlayWindowChange?: (w: PlayWindow) => void
}

/**
 * The all-time "Score, Accuracy and Real Avg TTK" metrics panel, shared by the
 * Sessions (Progress all) and Scenarios tabs. Supports a benchmark-rank overlay
 * (from the benchmark open on the Benchmarks tab) and a time-window zoom; the
 * Score trend line recomputes over the visible window.
 */
export function ScenarioMetricsPanel({
  scenarioName,
  items,
  sessions,
  mode = 'scenarios',
  title,
  info,
  storageKeyPrefix,
  selector,
  modalControls,
  playWindow: playWindowProp,
  onPlayWindowChange,
}: ScenarioMetricsPanelProps) {
  const [localWindow, setLocalWindow] = usePageState<PlayWindow>(`${storageKeyPrefix}:playWindow`, 'all')
  const playWindow = playWindowProp ?? localWindow
  const setPlayWindow = onPlayWindowChange ?? setLocalWindow

  // Benchmark rank overlay, fed by the benchmark currently open on the Benchmarks
  // tab. Only resolves/fetches progress while the overlay is enabled.
  const { showRanks, setShowRanks, scoreRanks, benchName, ranksUnavailable } =
    useScenarioRankOverlay(scenarioName, `${storageKeyPrefix}:showRanks`)

  const fullMetrics = useMemo(() => {
    if (mode === 'sessions' && sessions) {
      return computeSessionAverages(sessions, scenarioName)
    }
    const runs = items.filter(it => getScenarioName(it) === scenarioName)
    return groupByScenario(runs).get(scenarioName) ?? EMPTY
  }, [mode, sessions, items, scenarioName])

  // Limit to the N most-recent plays; the chart trend then recomputes over just
  // this window.
  const metrics = useMemo(() => sliceMetricsWindow(fullMetrics, playWindow), [fullMetrics, playWindow])

  return (
    <>
      {selector}
      {ranksUnavailable && (
        <div className="text-xs text-secondary">
          {benchName
            ? `"${scenarioName}" isn't part of the currently open benchmark (${benchName}).`
            : 'Open a benchmark on the Benchmarks tab to overlay its rank zones.'}
        </div>
      )}
      <SessionMetricsChart
        metrics={metrics}
        title={title}
        info={info}
        storageKeyPrefix={storageKeyPrefix}
        showTrend
        scoreRanks={scoreRanks}
        height={PANEL_HEIGHT}
        showPointsLimit={false}
        modalControls={modalControls}
        extraActions={
          <>
            <Toggle size="sm" label="Benchmark ranks" checked={showRanks} onChange={setShowRanks} />
            <PlayWindowDropdown value={playWindow} onChange={setPlayWindow} />
          </>
        }
      />
    </>
  )
}
