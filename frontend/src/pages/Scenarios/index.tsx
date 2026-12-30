import { ArrowUpRight, Plus } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { EventsOn } from '../../../wailsjs/runtime';
import { PerformanceVsSensChart } from '../../components/sessions/PerformanceVsSensChart';
import { ScenarioMetricsPanel } from '../../components/sessions/ScenarioMetricsPanel';
import { ScenarioPlaysPerDayChart } from '../../components/scenarios/ScenarioPlaysPerDayChart';
import { ScenarioPlayButton } from '../../components/shared/ScenarioPlayButton';
import { useScenarioLaunch } from '../../hooks/useScenarioLaunch';
import { Dropdown } from '../../components/shared/Dropdown';
import { ListDetail, ResultRow } from '../../components/shared/ListDetail';
import { useFavoriteBenchmarkFilters } from '../../hooks/useFavoriteBenchmarkFilters';
import { SegmentedControl } from '../../components/shared/SegmentedControl';
import { useUIState } from '../../hooks/useUIState';
import { usePageState } from '../../hooks/usePageState';
import { useScenarioHistory } from '../../hooks/useScenarioHistory';
import { useScenarioPlayCounts } from '../../hooks/useScenarioPlayCounts';
import { useStore } from '../../hooks/useStore';
import { useThresholdTracker } from '../../hooks/useThresholdTracker';
import { groupByScenario } from '../../lib/analysis/metrics';
import { getSettings } from '../../lib/internal';
import { resolveSelectedScenario } from '../../lib/scenarioSelection';
import { isTracked } from '../../lib/trainer/tracker';
import { formatRelativeAgoShort, getDatePlayed, getScenarioName } from '../../lib/utils';
import type { ScenarioRecord } from '../../types/ipc';


type DetailView = 'history' | 'sensitivity' | 'frequency'
type SortMode = 'az' | 'za' | 'recent' | 'oldest'

export function ScenariosPage() {
  const navigate = useNavigate()
  const { launching, play, launchError } = useScenarioLaunch()
  const [, setActive] = useUIState('trainer:activeScenario', '')
  const [view, setView] = usePageState<DetailView>('scenario:view', 'history', { persist: false })
  const scenarios = useStore(s => s.scenarios)
  const [sp, setSp] = useSearchParams()
  const [search, setSearch] = useState('')
  const [watchPath, setWatchPath] = useState<string>('stats')
  const [sortMode, setSortMode] = usePageState<SortMode>('scenarios:sort', 'recent')
  const [benchFilter, setBenchFilter] = usePageState<string>('scenarios:benchFilter', 'all')
  const benchOptions = useFavoriteBenchmarkFilters()
  const { tracked, track } = useThresholdTracker()

  // Authoritative list of every unique scenario ever played.
  const byName = useMemo(() => groupByScenario(scenarios), [scenarios])
  const names = useMemo(() => Array.from(byName.keys()), [byName])

  // Total on-disk play counts (same source as the Benchmarks tab). Used for the
  // list's play counts so they reflect every recorded play, not the bounded
  // in-memory store. Falls back to the store count for names not yet in the map.
  const playCounts = useScenarioPlayCounts()

  // Most-recent play date per scenario (scenarios are newest-first in the store, so
  // the first occurrence wins). Play counts come from byName to keep a single source.
  const lastPlayedByName = useMemo(() => {
    const m = new Map<string, string>()
    for (const it of scenarios) {
      const n = getScenarioName(it)
      if (!m.has(n)) m.set(n, getDatePlayed(it.stats))
    }
    return m
  }, [scenarios])

  // Sort the scenario list per the selected sort mode. Recency uses the most-recent
  // play timestamp; undated scenarios sort to the bottom (recent) / top (oldest).
  const sortedNames = useMemo(() => {
    const ts = (n: string) => {
      const d = lastPlayedByName.get(n)
      const t = d ? Date.parse(d) : NaN
      return Number.isNaN(t) ? 0 : t
    }
    const arr = [...names]
    switch (sortMode) {
      case 'za': arr.sort((a, b) => b.localeCompare(a)); break
      case 'recent': arr.sort((a, b) => ts(b) - ts(a)); break
      case 'oldest': arr.sort((a, b) => ts(a) - ts(b)); break
      case 'az':
      default: arr.sort((a, b) => a.localeCompare(b)); break
    }
    return arr
  }, [names, sortMode, lastPlayedByName])

  // Shared globally with the Sessions tab so switching here lands on whatever
  // scenario was last selected there (and vice versa).
  const [selection, setSelection] = usePageState<string>('selectedScenario', '', { scope: 'global' })
  const requestedName = sp.get('scenario')
  const activeName = resolveSelectedScenario(sortedNames, requestedName || selection)
  const inMenu = isTracked(tracked, activeName)
  // Selecting here pins the choice so the Sessions tab's auto-select-last-played
  // doesn't override it when the user switches back.
  const [, setAutoSelectLast] = usePageState<boolean>('autoSelectLast', true, { scope: 'global' })

  // Share a scenario requested by the URL (/scenarios?scenario=Name) with the Sessions tab.
  useEffect(() => {
    if (requestedName) setSelection(requestedName)
  }, [requestedName, setSelection])

  // Resolve current watch path for the empty-state hint; update on watcher restarts.
  useEffect(() => {
    let off: (() => void) | null = null
    getSettings().then(s => {
      if (s && typeof s.statsDir === 'string' && s.statsDir.trim().length > 0) {
        setWatchPath(s.statsDir)
      }
    }).catch(() => { /* ignore */ })
    try {
      off = EventsOn('watcher:started', (data: any) => {
        const p = data && (data.path || data.Path)
        if (typeof p === 'string' && p.length > 0) setWatchPath(p)
      })
    } catch { /* ignore */ }
    return () => { try { off && off() } catch { /* ignore */ } }
  }, [])

  const filteredNames = useMemo(() => {
    let list = sortedNames
    // Filter to scenarios belonging to the selected favorited benchmark.
    if (benchFilter !== 'all') {
      const set = benchOptions.find(o => o.id === benchFilter)?.scenarios
      if (set) list = list.filter(n => set.has(n))
    }
    const q = search.trim().toLowerCase()
    return q ? list.filter(n => n.toLowerCase().includes(q)) : list
  }, [sortedNames, benchFilter, benchOptions, search])

  const prettyPath = useMemo(() => {
    const p = (watchPath || '').trim()
    if (!p) return 'stats/'
    return p.endsWith('/') ? p : p + '/'
  }, [watchPath])

  const selectName = (name: string) => {
    setSelection(name)
    setAutoSelectLast(false)
    const p = new URLSearchParams(sp)
    p.set('scenario', name)
    setSp(p)
  }

  return (
    <ListDetail
      detailHeight="content"
      id="scenarios:list"
      title="Scenarios"
      search={search}
      filterKey={`${sortMode}:${benchFilter}`}
      onSearch={setSearch}
      filters={<>
        <Dropdown
          size="sm"
          label="Sort"
          value={sortMode}
          onChange={(v) => setSortMode(v as SortMode)}
          options={[
            { label: 'Alphabetical (A-Z)', value: 'az' },
            { label: 'Reverse alphabetical (Z-A)', value: 'za' },
            { label: 'Most recently played', value: 'recent' },
            { label: 'Least recently played', value: 'oldest' },
          ]}
        />
        <Dropdown
          size="sm"
          label="Benchmark"
          value={benchFilter}
          onChange={(v) => setBenchFilter(v)}
          options={[
            { label: 'All benchmarks', value: 'all' },
            ...benchOptions.map(o => ({ label: o.label, value: o.id })),
          ]}
        />
      </>}
      items={filteredNames}
      renderItem={(name) => {
        const count = playCounts.get(name) ?? byName.get(name)?.score.length ?? 0
        const lastPlayed = lastPlayedByName.get(name)
        return (
          <ResultRow
            label={name}
            summary={`${count} ${count === 1 ? 'play' : 'plays'}`}
            ago={lastPlayed ? formatRelativeAgoShort(lastPlayed) : ''}
            selected={activeName === name}
            onSelect={() => selectName(name)}
          />
        )
      }}
      emptyPlaceholder={
        scenarios.length === 0 ? (
          <div className="p-3 text-sm text-secondary">Play a scenario in KovaaK's to see its stats here. Make sure your stats are being saved to the <span className="font-medium">{prettyPath}</span> folder.</div>
        ) : (
          <div className="p-3 text-sm text-secondary">No scenarios match your search.</div>
        )
      }
      detailHeader={activeName ? (
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <div className="flex flex-auto items-center gap-2 min-w-0 max-w-full">
            <h2 className="text-lg font-semibold tracking-tight truncate" title={activeName}>{activeName}</h2>
            <ScenarioPlayButton name={activeName} launching={launching} play={play} />
          </div>
          <SegmentedControl<DetailView> value={view} onChange={setView}
            options={[
              { value: 'history', label: 'Performance' },
              { value: 'sensitivity', label: 'Performance vs sens' },
              { value: 'frequency', label: 'Plays per day' },
            ]}
          />
          <button
            className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold px-3 py-1.5 rounded-lg border border-primary text-primary hover:bg-surface-3"
            onClick={() => {
              if (inMenu) {
                setActive(activeName)
                navigate('/trainer')
              } else {
                track(activeName)
              }
            }}
          >
            {inMenu ? <><ArrowUpRight size={14} />Open in Train</> : <><Plus size={14} />Add to menu</>}
          </button>
          {launchError && <div className="basis-full">{launchError}</div>}
        </div>
      ) : null}
      detail={<ScenarioDetail view={view} scenarioName={activeName} scenarios={scenarios} />}
    />
  )
}

function ScenarioDetail({ scenarioName, scenarios, view }: { view: DetailView; scenarioName: string; scenarios: ScenarioRecord[] }) {
  // Bounded store data for the selected scenario, used as an instant fallback
  // while the full history loads.
  const storeFallback = useMemo(
    () => scenarios.filter(it => getScenarioName(it) === scenarioName),
    [scenarios, scenarioName]
  )
  // Full (unbounded) play history so the panels show every recorded run,
  // matching the Benchmarks tab play counts.
  const { records: history } = useScenarioHistory(scenarioName, storeFallback)

  const metricsInfo = (
    <div>
      <div className="mb-2">Score, Accuracy (%), and Real Avg TTK (s) across recorded runs of this scenario. Latest point is the most recent.</div>
      <ul className="list-disc pl-5 text-secondary">
        <li>Score uses the left axis; Accuracy and Real Avg TTK use their own right axes.</li>
        <li>Use "Window" to limit to recent runs (last 20 / 40 plays); the trend line and its slope update to match.</li>
        <li>"Benchmark ranks" shows the rank zones and thresholds of the open benchmark.</li>
      </ul>
    </div>
  )

  if (!scenarioName) return <div className="p-8 text-center text-secondary">Select a scenario to view details</div>

  if (view === 'sensitivity') return <PerformanceVsSensChart items={history} scenarioName={scenarioName} />
  if (view === 'frequency') return <ScenarioPlaysPerDayChart items={history} scenarioName={scenarioName} days={30} />

  return (
    <div className="space-y-4">
      <ScenarioMetricsPanel
        scenarioName={scenarioName}
        items={history}
        title="Historical Performance"
        info={metricsInfo}
        storageKeyPrefix="scenario"
      />
    </div>
  )
}

export default ScenariosPage
