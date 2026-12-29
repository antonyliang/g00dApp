import { useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { DailyActivity } from '../../../components/sessions/DailyActivity';
import { MetricsControls } from '../../../components/sessions/MetricsControls';
import { PerformanceVsSensChart } from '../../../components/sessions/PerformanceVsSensChart';
import { PlayWindowDropdown, sliceMetricsWindow, type PlayWindow } from '../../../components/sessions/playWindow';
import { ScenarioBenchmarkProgress } from '../../../components/sessions/ScenarioBenchmarkProgress';
import { SessionMetricsChart } from '../../../components/sessions/SessionMetricsChart';
import { SessionMixChart } from '../../../components/sessions/SessionMixChart';
import { SummaryStats } from '../../../components/sessions/SummaryStats';
import { Toggle } from '../../../components/shared/Toggle';
import { useOpenedBenchmarkProgress } from '../../../hooks/useOpenedBenchmarkProgress';
import { usePageState } from '../../../hooks/usePageState';
import { useStore } from '../../../hooks/useStore';
import { useUIState } from '../../../hooks/useUIState';
import { groupByScenario } from '../../../lib/analysis/metrics';
import { findScenarioInProgress } from '../../../lib/benchmarks/progress';
import { findScenarioName } from '../../../lib/scenarioSelection';
import { formatNumber, getScenarioName, pluralize } from '../../../lib/utils';
import type { Session } from '../../../types/domain';

type OverviewTabProps = { session: Session | null }

export function OverviewTab({ session }: OverviewTabProps) {
  const items = session?.items ?? []
  const allSessions = useStore(s => s.sessions)

  // Group per scenario name and collect metrics (newest -> oldest order)
  const byName = useMemo(() => groupByScenario(items), [items])

  const names = useMemo(() => Array.from(byName.keys()), [byName])
  // Shared globally so the selection follows across the Progress (all) tab and the
  // Scenarios tab (see ProgressAll / ScenariosPage).
  const [selectedName, setSelectedName] = usePageState<string>('selectedScenario', '', { scope: 'global' })
  const [autoSelectLast, setAutoSelectLast] = usePageState<boolean>('autoSelectLast', true, { scope: 'global' })
  // Time-window shared with the Progress (all) tab (both live on the Sessions page).
  const [playWindow, setPlayWindow] = usePageState<PlayWindow>('session:playWindow', 'all')

  // When auto-select is enabled, follow the last played scenario name
  useEffect(() => {
    if (!autoSelectLast || items.length === 0) return
    const last = items[0] // items sorted newest first within session
    const name = getScenarioName(last)
    setSelectedName(name)
  }, [autoSelectLast, items])

  // The selection is shared with the Progress (all) tab, which can hold a scenario
  // not played in this session. Fall back to an in-session scenario for display
  // without overwriting the shared selection (so Progress (all) keeps it).
  const effectiveName = findScenarioName(names, selectedName) ?? names[0] ?? ''

  const metrics = byName.get(effectiveName) ?? { score: [], acc: [], ttk: [] }
  // Limit the chart to the most-recent N plays, matching the Progress (all) tab.
  const windowedMetrics = useMemo(() => sliceMetricsWindow(metrics, playWindow), [metrics, playWindow])

  const [showBreakdown, setShowBreakdown] = usePageState('session:breakdown', true)
  const selectScenario = (name: string) => {
    setSelectedName(name)
    setAutoSelectLast(false)
  }

  // Opened benchmark and progress (shared hook)
  const [sp] = useSearchParams()
  const [openBenchId] = useUIState<string | null>('global:openBenchmark', null)
  const selId = sp.get('b') || openBenchId || null
  const { selectedBenchId, bench, difficultyIndex: benchDifficultyIdx, progress: benchProgress, loading: benchLoading, error: benchError } = useOpenedBenchmarkProgress({ id: selId })

  // Optional benchmark rank-zone overlay, fed by the benchmark currently open on
  // the Benchmarks tab. Reuses benchProgress fetched above for the progress card.
  const [showRanks, setShowRanks] = usePageState<boolean>('overview:showRanks', false)
  const scoreRanks = useMemo(() => {
    if (!showRanks) return null
    const s = findScenarioInProgress(benchProgress, effectiveName)
    if (s?.thresholds?.length) return { ranks: benchProgress?.ranks || [], thresholds: s.thresholds }
    return null
  }, [showRanks, benchProgress, effectiveName])
  const benchName = bench ? `${bench.abbreviation} ${bench.benchmarkName}` : null
  const ranksUnavailable = showRanks && !scoreRanks

  // Scenario progress UI is encapsulated in its own component below

  const infoContent = (
    <div>
      <div className="mb-2">Metrics for the selected scenario within this session. Latest point is the most recent run.</div>
      <ul className="list-disc pl-5 text-secondary">
        <li>Score uses the left axis.</li>
        <li>Accuracy (%) and Real Avg TTK (s) use their own right axes.</li>
        <li>Enable "Benchmark ranks" to overlay the rank zones of the benchmark currently open on the Benchmarks tab.</li>
      </ul>
    </div>
  )

  return (
    <div className="space-y-3">
      <section aria-label="Played this session">
        <button type="button" aria-expanded={showBreakdown} onClick={() => setShowBreakdown(!showBreakdown)}
          className="flex w-full items-center justify-between pb-2 text-sm font-semibold">
          <span>Played this session · {pluralize(names.length, 'scenario')}</span>
          <span className="text-xs font-medium text-secondary">{showBreakdown ? 'Hide' : 'Show'}</span>
        </button>
        {showBreakdown && (
          <div className="max-h-32 overflow-auto border-y border-primary divide-y divide-primary">
            {names.map(name => {
              const { score } = byName.get(name)!
              return (
                <button key={name} onClick={() => selectScenario(name)} aria-pressed={name === effectiveName}
                  className="flex w-full items-center gap-3 px-3 py-1.5 text-left text-sm tabular-nums hover:bg-surface-3 aria-pressed:bg-surface-3">
                  <span className="flex-1 truncate font-medium" title={name}>{name}</span>
                  <span className="text-xs text-secondary">{pluralize(score.length, 'run')}</span>
                  <span className="w-32 text-right text-xs">Best <b>{formatNumber(Math.max(...score))}</b></span>
                </button>
              )
            })}
          </div>
        )}
      </section>

      {/* Global controls for this tab */}
      <MetricsControls
        names={names}
        selectedName={effectiveName}
        onSelect={selectScenario}
        autoSelectLast={autoSelectLast}
        onToggleAuto={setAutoSelectLast}
        playCount={byName.get(effectiveName)?.score.length ?? 0}
      />

      {ranksUnavailable && (
        <div className="text-xs text-secondary">
          {benchName
            ? `"${effectiveName}" isn't part of the currently open benchmark (${benchName}).`
            : 'Open a benchmark on the Benchmarks tab to overlay its rank zones.'}
        </div>
      )}

      <SessionMetricsChart
        metrics={windowedMetrics}
        title="Score, Accuracy and Real Avg TTK"
        info={infoContent}
        storageKeyPrefix="overview"
        // Match the panel height used on the Progress (all) tab (ScenarioMetricsPanel).
        height={560}
        showPointsLimit={false}
        scoreRanks={scoreRanks}
        extraActions={
          <>
            <Toggle size="sm" label="Benchmark ranks" checked={showRanks} onChange={setShowRanks} />
            <PlayWindowDropdown value={playWindow} onChange={setPlayWindow} />
          </>
        }
        modalControls={
          <MetricsControls
            names={names}
            selectedName={effectiveName}
            onSelect={selectScenario}
            autoSelectLast={autoSelectLast}
            onToggleAuto={setAutoSelectLast}
            playCount={byName.get(effectiveName)?.score.length ?? 0}
          />
        }
      />

      <DailyActivity currentSession={session} allSessions={allSessions} />
      <SummaryStats score={metrics.score} acc={metrics.acc} ttk={metrics.ttk} storageKeyPrefix="overview" />

      {/* Benchmark progress for the selected scenario (if available) */}
      <ScenarioBenchmarkProgress
        bench={bench || null}
        progress={benchProgress}
        scenarioName={effectiveName}
        selectedBenchId={selectedBenchId}
        loading={benchLoading}
        error={benchError}
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <PerformanceVsSensChart items={items} scenarioName={effectiveName} />
        <SessionMixChart items={items} />
      </div>
    </div>
  )
}
