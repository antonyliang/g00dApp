import { AddScenarios } from '../../components/trainer/AddScenarios'
import { Menus } from '../../components/trainer/Menus'
import { dayWindow } from '../../lib/trainer/menu'
import { ChevronUp, Eraser, Target } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { EventsOn } from '../../../wailsjs/runtime'
import { Dropdown } from '../../components/shared/Dropdown'
import { InlineBenchmarkRows } from '../../components/trainer/InlineBenchmarkRows'
import { RankScrollControls } from '../../components/trainer/RankScrollControls'
import { PinnedRow } from '../../components/trainer/PinnedRow'
import { ThresholdTracker } from '../../components/trainer/ThresholdTracker'
import { useBenchmarkCatalogRevision } from '../../hooks/useBenchmarkCatalogRevision'
import { useBenchmarkRowActions } from '../../hooks/useBenchmarkRowActions'
import { useBenchmarkVisibilitySettings } from '../../hooks/useBenchmarkVisibility'
import { useOpenInSessions } from '../../hooks/useOpenInSessions'
import { usePageState } from '../../hooks/usePageState'
import { useScenarioPlayCounts } from '../../hooks/useScenarioPlayCounts'
import { useStore } from '../../hooks/useStore'
import { useThresholdTracker } from '../../hooks/useThresholdTracker'
import type { TargetMode } from '../../lib/benchmarks/target'
import { benchmarkColumnsTemplate, type BenchmarkColumnFlags } from '../../lib/benchmarks/columns'
import { INLINE_SCENARIO_COL_WIDTH, RANK_MIN_WIDTH } from '../../lib/benchmarks/layout'
import { getAllBenchmarkProgresses, getBenchmarks, getFavoriteBenchmarks } from '../../lib/internal'
import {
  buildBenchmarkRowIndex,
  excludeScenarioKeys,
  playedKeysSince,
  type BenchmarkRowRef,
  type PlayStamp,
} from '../../lib/trainer/benchmarkRefs'
import { sessionProgressWindow } from '../../lib/trainer/tracker'
import { getDatePlayed, getScenarioName, normalizePlayCounts, normalizeScenarioKey } from '../../lib/utils'
import type { Benchmark, BenchmarkProgress as ProgressModel } from '../../types/ipc'

const THRESHOLD_OPTIONS = [
  { label: '95%', value: '0.95' },
  { label: '90%', value: '0.9' },
  { label: '85%', value: '0.85' },
]

const INLINE_COLUMNS: BenchmarkColumnFlags = {
  showTargetCol: true,
  showHistoryCol: false,
}

export function TrainerPage() {
  const goalViewport = useRef<HTMLDivElement>(null)
  const playedViewport = useRef<HTMLDivElement>(null)
  const activeSession = useStore(s => s.isInSession ? s.sessions[0] : null)

  // One threshold for new goals and the inline benchmark rows.
  const [threshold, setThreshold] = usePageState<number>('bench:progress:threshold', 0.95)

  // Collapsed state persists: this section is noise to anyone who trains only
  // the scenarios they have goals for, and it should stay shut once shut.
  const [playedCollapsed, setPlayedCollapsed] = usePageState<boolean>('playedThisSession:collapsed', false)

  // The list's own clear action only filters the untracked scenarios.
  const [playedClearedAt, setPlayedClearedAt] = usePageState<number>('playedThisSession:clearedAt', 0)

  const [favorites, setFavorites] = useState<string[]>([])
  const [benchmarks, setBenchmarks] = useState<Benchmark[]>([])
  const [progressWarning, setProgressWarning] = useState<string | null>(null)
  const [progresses, setProgresses] = useState<Record<number, ProgressModel>>({})
  // Reloads the catalog when it is synced from evxl.app or reverted.
  const catalogRevision = useBenchmarkCatalogRevision()

  useEffect(() => {
    let cancelled = false
    Promise.all([getFavoriteBenchmarks(), getBenchmarks(), getAllBenchmarkProgresses()])
      .then(([favs, list, progs]) => {
        if (cancelled) return
        setFavorites(favs)
        setBenchmarks(list)
        setProgresses(previous => ({ ...previous, ...progs.progresses }))
        setProgressWarning(Object.keys(progs.failures).length ? 'Some benchmark progress could not be loaded. Showing available results.' : null)
      })
      .catch((e) => { if (!cancelled) setProgressWarning(String(e)) })
    return () => { cancelled = true }
  }, [catalogRevision])

  useEffect(() => {
    let cancelled = false
    let t: any = null
    const refresh = () => {
      getAllBenchmarkProgresses()
        .then(p => { if (!cancelled) {
          setProgresses(previous => ({ ...previous, ...p.progresses }))
          setProgressWarning(Object.keys(p.failures).length ? 'Some benchmark progress could not be loaded. Showing available results.' : null)
        } })
        .catch(() => { /* ignore */ })
    }
    const trigger = () => {
      if (t) clearTimeout(t)
      t = setTimeout(refresh, 700)
    }
    const offAdd = EventsOn('scenario:added', trigger)
    const offUpd = EventsOn('scenario:updated', trigger)
    return () => {
      cancelled = true
      if (t) clearTimeout(t)
      try { offAdd() } catch { /* ignore */ }
      try { offUpd() } catch { /* ignore */ }
    }
  }, [])

  const tracker = useThresholdTracker()
  const { tracked, track, clearedAt } = tracker
  const recent = useStore(s => s.scenarios)
  const [period, setPeriod] = usePageState<'today' | 'session'>('period', 'today')
  const [day, setDay] = useState(() => new Date())
  useEffect(() => {
    const refresh = () => setDay(new Date())
    const timer = window.setTimeout(refresh, Math.max(1, dayWindow(day, null).through + 1 - Date.now()))
    window.addEventListener('focus', refresh)
    return () => { window.clearTimeout(timer); window.removeEventListener('focus', refresh) }
  }, [day])
  const progressWindow = useMemo(() => period === 'today' ? dayWindow(day, clearedAt)
    : sessionProgressWindow(activeSession, clearedAt), [period, day, activeSession, clearedAt])
  const records = period === 'today' ? recent : activeSession?.items

  const plays = useMemo<PlayStamp[]>(() => {
    if (!records || !progressWindow) return []
    const scenarioCutoffs = new Map(tracked.map(s => [normalizeScenarioKey(s.name), s.countsFrom ?? -Infinity]))
    return records.map(item => ({
      key: normalizeScenarioKey(getScenarioName(item)),
      ts: Date.parse(getDatePlayed(item.stats)),
    })).filter(({ key, ts }) => key && ts <= progressWindow.through && ts >= Math.max(progressWindow.from, scenarioCutoffs.get(key) ?? -Infinity))
  }, [records, progressWindow, tracked])
  // Scenarios played this session; decides which benchmark rows are shown.
  const playedKeys = useMemo(() => new Set(plays.map(p => p.key)), [plays])

  // The inline rows' Plays column shows all-time totals, as the Benchmarks tab
  // does; the session count lives in each scenario's header instead.
  const rawTotalPlayCounts = useScenarioPlayCounts()
  const totalPlayCounts = useMemo(() => normalizePlayCounts(rawTotalPlayCounts), [rawTotalPlayCounts])

  const untrackedPlayedKeys = useMemo(
    () => playedKeysSince(plays, playedClearedAt),
    [plays, playedClearedAt],
  )

  // Read once here and resolved per benchmark inside the index: which rank columns
  // are visible depends on the benchmark, the preferences behind it do not.
  const { settings: visibility } = useBenchmarkVisibilitySettings()

  const index = useMemo(
    () => buildBenchmarkRowIndex({ favorites, benchmarks, progresses, playedKeys, visibility }),
    [favorites, benchmarks, progresses, playedKeys, visibility],
  )

  const trackedKeys = useMemo(
    () => new Set(tracked.map(t => normalizeScenarioKey(t.name))),
    [tracked],
  )

  const untrackedScenarios = useMemo(
    () => groupByScenario(
      excludeScenarioKeys(index.refs, trackedKeys).filter(r => untrackedPlayedKeys.has(r.scenarioKey)),
    ),
    [index, trackedKeys, untrackedPlayedKeys],
  )

  const { settings, actions, overlays, saveScoring } = useBenchmarkRowActions(threshold)

  const overrides = useMemo(() => {
    if (!settings) return null
    const map = new Map<string, TargetMode>()
    for (const [name, { formula }] of Object.entries(settings.scenarioNotes ?? {})) {
      if (formula === 'decay' || formula === 'raw') map.set(normalizeScenarioKey(name), formula)
    }
    return map
  }, [settings])

  const openInSessions = useOpenInSessions()

  // One template for every inline grid on the page, with fixed-width rank tracks
  // and room for the deepest rank ladder on show. A benchmark with a shallower
  // ladder leaves its trailing tracks empty, so every block's columns line up
  // under the single horizontal scroller.
  const maxRankCount = useMemo(
    () => index.refs.reduce((m, r) => Math.max(m, r.visibleRankIndices.length), 0),
    [index],
  )
  const template = useMemo(() => benchmarkColumnsTemplate({
    ...INLINE_COLUMNS,
    scenarioWidth: INLINE_SCENARIO_COL_WIDTH,
    visibleRankCount: maxRankCount,
    hasEnergy: false,
    rankTrack: `${RANK_MIN_WIDTH}px`,
  }), [maxRankCount])

  const rowsFor = useCallback((refs: readonly BenchmarkRowRef[], mode?: TargetMode) => (
    <InlineBenchmarkRows
      refs={refs}
      mode={mode}
      template={template}
      columns={INLINE_COLUMNS}
      settings={settings}
      playCounts={totalPlayCounts}
      threshold={threshold}
      actions={actions}
    />
  ), [template, settings, totalPlayCounts, threshold, actions])

  // A tracked scenario shows its benchmark rows once it has been played this session.
  const extrasFor = useCallback((name: string, mode: TargetMode) => {
    const refs = index.byScenario.get(normalizeScenarioKey(name))
    return refs?.length ? rowsFor(refs, mode) : null
  }, [index, rowsFor])

  return (
    <div className="p-4 h-full overflow-auto space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">Training menu</h1>
        <select aria-label="Count plays for" className="bg-surface-2 border border-primary rounded px-2 py-1 text-sm"
          value={period} onChange={event => setPeriod(event.target.value === 'today' ? 'today' : 'session')}>
          <option value="today">Today</option>
          <option value="session">Current session</option>
        </select>
        <div className="flex-1" />
        <Menus tracker={tracker} ratio={threshold} />
        <AddScenarios overrides={overrides} tracked={tracked} benchmarks={benchmarks} progresses={progresses} onAdd={tracker.appendScenarios} />
      </div>
      {progressWarning && <div role="status" className="text-sm text-secondary">{progressWarning}</div>}
      {/* Each section gets its own horizontal scroller, so scrolling the benchmark
          rows in one does not drag the other sideways. Within a section every row
          shares one fixed-width grid template, so the columns still line up under
          its scrollbar; headings and goal rows are `sticky left-0`, so they stay
          put while the rank columns move under them. */}
      <div ref={goalViewport} role="region" aria-label="Training progress" tabIndex={0} className="overflow-x-auto">
        <div className="w-full min-w-max">
          <ThresholdTracker
            tracker={tracker}
            window={progressWindow}
            extrasFor={extrasFor}
            defaultRatio={threshold}
            overrides={overrides}
            onOverride={saveScoring}
            headerSlot={tracked.length > 0 || index.refs.length > 0 ? <>
              <RankScrollControls viewport={goalViewport} />
              <Dropdown
                size="sm"
                label="Threshold"
                ariaLabel="Threshold"
                value={String(threshold)}
                onChange={(v) => setThreshold(Number(v))}
                options={THRESHOLD_OPTIONS}
              />
            </> : null}
          />
        </div>
      </div>

      {tracked.length === 0 && favorites.length === 0 && (
        <div className="text-secondary text-sm">
          Favorite a benchmark on the Benchmarks tab to see your benchmark
          progress here too.
        </div>
      )}

      {untrackedScenarios.length > 0 && (
        <div ref={playedViewport} role="region" aria-label="Played scenarios" tabIndex={0} className="overflow-x-auto">
          <div className="w-full min-w-max space-y-2">
            <PinnedRow
              left={
                <>
                  <div className="text-base font-medium text-primary">Played {period === 'today' ? 'today' : 'this session'}</div>
                  <span className="text-secondary text-sm">
                    · {untrackedScenarios.length} scenario{untrackedScenarios.length === 1 ? '' : 's'}
                  </span>
                </>
              }
              right={
                <>
                  {!playedCollapsed && <RankScrollControls viewport={playedViewport} />}
                  <button
                    className="inline-flex items-center gap-1 text-xs px-1.5 py-1 rounded text-secondary hover:text-primary hover:bg-surface-3"
                    onClick={() => setPlayedClearedAt(Date.now())}
                    title="Clear these scenarios from the list. Any you play again come back; tracked scenarios are untouched."
                  >
                    <Eraser size={14} />clear
                  </button>
                  <button
                    className="p-1 rounded hover:bg-surface-3 text-primary"
                    onClick={() => setPlayedCollapsed(c => !c)}
                    title={playedCollapsed ? 'Show played scenarios' : 'Hide played scenarios'}
                    aria-label={playedCollapsed ? 'Show played scenarios' : 'Hide played scenarios'}
                    aria-expanded={!playedCollapsed}
                  >
                    <ChevronUp
                      size={18}
                      className={`transition-transform ${playedCollapsed ? 'rotate-180' : ''}`}
                    />
                  </button>
                </>
              }
            />
            {/* Unmounted rather than hidden: collapsing this is worth doing partly
                because it stops rendering a benchmark grid per scenario. */}
            {!playedCollapsed && (
              <>
                <div className="sticky left-0 w-fit text-secondary text-xs">
                  In a favorited benchmark, with no goal set.
                </div>
                <div className="border border-primary rounded divide-y divide-primary">
                  {untrackedScenarios.map(({ key, name, refs }) => (
                    <div key={key} className="px-3 py-2 text-sm">
                      <div className="sticky left-0 w-fit max-w-full flex items-center gap-2">
                        <button
                          className="min-w-0 truncate text-primary hover:underline text-left"
                          onClick={() => openInSessions(name)}
                          title={`${name} — open in Sessions`}
                        >
                          {name}
                        </button>
                        <button
                          className="shrink-0 inline-flex items-center gap-1 text-xs px-1.5 py-0.5 rounded text-secondary hover:text-primary hover:bg-surface-3"
                          onClick={() => track(name, threshold)}
                          title={`Track ${name} and set a goal`}
                        >
                          <Target size={12} />track
                        </button>
                      </div>
                      {rowsFor(refs)}
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {overlays}
    </div>
  )
}

/** Buckets refs by scenario, in first-seen order, keeping a display name for each. */
function groupByScenario(
  refs: readonly BenchmarkRowRef[],
): Array<{ key: string, name: string, refs: BenchmarkRowRef[] }> {
  const byScenario = new Map<string, { name: string, refs: BenchmarkRowRef[] }>()
  for (const ref of refs) {
    const bucket = byScenario.get(ref.scenarioKey)
    if (bucket) bucket.refs.push(ref)
    else byScenario.set(ref.scenarioKey, { name: ref.scenario.name, refs: [ref] })
  }
  return Array.from(byScenario, ([key, v]) => ({ key, ...v }))
}

export default TrainerPage
