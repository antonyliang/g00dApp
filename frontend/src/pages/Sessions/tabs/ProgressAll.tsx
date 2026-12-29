import { useEffect, useMemo } from 'react';
import { MetricsControls } from '../../../components/sessions/MetricsControls';
import { PerformanceVsSensChart } from '../../../components/sessions/PerformanceVsSensChart';
import type { PlayWindow } from '../../../components/sessions/playWindow';
import { ScenarioMetricsPanel } from '../../../components/sessions/ScenarioMetricsPanel';
import { ScoreDistributionChart } from '../../../components/sessions/ScoreDistributionChart';
import { SummaryStats } from '../../../components/sessions/SummaryStats';
import { usePageState } from '../../../hooks/usePageState';
import { useScenarioHistory } from '../../../hooks/useScenarioHistory';
import { useStore } from '../../../hooks/useStore';
import { computeSessionAverages, groupByScenario } from '../../../lib/analysis/metrics';
import { resolveSelectedScenario, withSelectedScenario } from '../../../lib/scenarioSelection';
import { getScenarioName } from '../../../lib/utils';

export function ProgressAllTab() {
  // All scenarios across all sessions (newest first in store)
  const scenarios = useStore(s => s.scenarios)
  const sessions = useStore(s => s.sessions)

  const byName = useMemo(() => groupByScenario(scenarios), [scenarios])
  const names = useMemo(() => Array.from(byName.keys()), [byName])

  // Shared globally so the selection follows across the Overview tab and the
  // Scenarios tab (see Overview / ScenariosPage).
  const [selection, setSelection] = usePageState<string>('selectedScenario', '', { scope: 'global' })
  const selectedName = resolveSelectedScenario(names, selection)
  const options = useMemo(() => withSelectedScenario(names, selectedName), [names, selectedName])
  const [autoSelectLast, setAutoSelectLast] = usePageState<boolean>('autoSelectLast', true, { scope: 'global' })
  const [mode, setMode] = usePageState<'scenarios' | 'sessions'>('progressAll:mode', 'scenarios')
  // Time-window shared with the Overview tab (both live on the Sessions page).
  const [playWindow, setPlayWindow] = usePageState<PlayWindow>('session:playWindow', 'all')

  // Follow last played scenario name globally when auto-select is enabled
  useEffect(() => {
    if (!autoSelectLast || scenarios.length === 0) return
    setSelection(getScenarioName(scenarios[0])) // newest first in store
  }, [autoSelectLast, scenarios])

  // Bounded store data for the selected scenario, used as an instant fallback
  // for the full history while it loads.
  const storeFallback = useMemo(
    () => scenarios.filter(it => getScenarioName(it) === selectedName),
    [scenarios, selectedName]
  )

  // Full (unbounded) play history for the selected scenario. This is what the
  // Benchmarks tab play-count scan sees, so the panels now agree with it.
  const { records: history } = useScenarioHistory(selectedName, storeFallback)

  // All-time summary, independent of the chart's time-window zoom.
  // Derive from the full history rather than the bounded store.
  const metricsRuns = useMemo(
    () => groupByScenario(history).get(selectedName) ?? { score: [], acc: [], ttk: [] },
    [history, selectedName]
  )
  const metricsSessions = useMemo(() => computeSessionAverages(sessions, selectedName), [sessions, selectedName])
  const summaryMetrics = mode === 'sessions' ? metricsSessions : metricsRuns

  const infoContent = (
    <div>
      <div className="mb-2">Metrics for the selected scenario across all your recorded runs. In Sessions view, values are averaged per session. Latest point is the most recent.</div>
      <ul className="list-disc pl-5 text-secondary">
        <li>Score uses the left axis; Accuracy (%) and Real Avg TTK (s) use their own right axes.</li>
        <li>Use "Window" to zoom to recent runs (the trend line follows); "Benchmark ranks" overlays the open benchmark's rank zones.</li>
      </ul>
    </div>
  )

  const controls = (
    <MetricsControls
      names={options}
      selectedName={selectedName}
      onSelect={(v) => { setSelection(v); setAutoSelectLast(false) }}
      autoSelectLast={autoSelectLast}
      onToggleAuto={setAutoSelectLast}
      mode={mode}
      onModeChange={setMode}
    />
  )

  return (
    <div className="space-y-3">
      <div className="text-xs text-secondary">
        This tab shows your overall progress across all recorded runs. It’s the same for every session and updates live as you play.
      </div>

      <ScenarioMetricsPanel
        scenarioName={selectedName}
        items={history}
        sessions={sessions}
        mode={mode}
        title="Historical Performance"
        info={infoContent}
        storageKeyPrefix="progressAll"
        selector={controls}
        modalControls={controls}
        playWindow={playWindow}
        onPlayWindowChange={setPlayWindow}
      />

      <SummaryStats title="Progress summary" score={summaryMetrics.score} acc={summaryMetrics.acc} ttk={summaryMetrics.ttk} storageKeyPrefix="progressAll" />

      <ScoreDistributionChart
        scenarioName={selectedName}
        items={history}
        sessions={sessions}
        mode={mode}
        storageKeyPrefix="progressAll"
        playWindow={playWindow}
        onPlayWindowChange={setPlayWindow}
      />

      <PerformanceVsSensChart items={history} scenarioName={selectedName} />
    </div>
  )
}
