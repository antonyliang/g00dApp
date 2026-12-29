import { Search, Target } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { EventsOn } from '../../../wailsjs/runtime';
import { PerformanceVsSensChart } from '../../components/sessions/PerformanceVsSensChart';
import { ScenarioMetricsPanel } from '../../components/sessions/ScenarioMetricsPanel';
import { ScenarioPlaysPerDayChart } from '../../components/scenarios/ScenarioPlaysPerDayChart';
import { Dropdown } from '../../components/shared/Dropdown';
import { Input } from '../../components/shared/Input';
import { ListDetail } from '../../components/shared/ListDetail';
import { useFavoriteBenchmarkFilters } from '../../hooks/useFavoriteBenchmarkFilters';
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


type SortMode = 'az' | 'za' | 'recent' | 'oldest'

export function ScenariosPage() {
  const scenarios = useStore(s => s.scenarios)
  const [sp, setSp] = useSearchParams()
  const [search, setSearch] = useState('')
  const [watchPath, setWatchPath] = useState<string>('stats')
  const [sortMode, setSortMode] = usePageState<SortMode>('scenarios:sort', 'az')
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
  const activeName = resolveSelectedScenario(names, requestedName || selection)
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
    <div className="space-y-4 h-full flex flex-col p-4">
      <div className="flex-1 min-h-0">
        <ListDetail
          id="scenarios:list"
          title={`Scenarios (${filteredNames.length})`}
          listHeader={
            <div className="p-2 space-y-2">
              <Input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search scenarios..."
                icon={<Search size={14} />}
                fullWidth
                size="sm"
              />
              <div className="flex flex-wrap gap-2">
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
              </div>
            </div>
          }
          items={filteredNames}
          getKey={(n) => n}
          renderItem={(n) => {
            const count = playCounts.get(n) ?? byName.get(n)?.score.length ?? 0
            const lastPlayed = lastPlayedByName.get(n)
            return (
              <button key={n} onClick={() => selectName(n)}
                className={`w-full text-left p-2 rounded border ${activeName === n ? 'bg-surface-3 border-primary' : 'border-primary hover:bg-surface-3'}`}>
                <div className="font-medium text-primary truncate" title={n}>{n}</div>
                <div className="text-xs text-secondary">
                  {count} {count === 1 ? 'play' : 'plays'}
                  {lastPlayed ? ` • ${formatRelativeAgoShort(lastPlayed)}` : ''}
                </div>
              </button>
            )
          }}
          emptyPlaceholder={
            scenarios.length === 0 ? (
              <div className="p-3 text-sm text-secondary">Play a scenario in KovaaK's to see its stats here. Make sure your stats are being saved to the <code className="font-mono">{prettyPath}</code> folder.</div>
            ) : (
              <div className="p-3 text-sm text-secondary">No scenarios match your search.</div>
            )
          }
          detailHeader={activeName ? (
            <div className="flex items-center gap-2 min-w-0">
              <div className="text-base font-medium text-primary truncate" title={activeName}>{activeName}</div>
              <button
                className="ml-auto inline-flex items-center gap-1 text-xs px-2 py-1 rounded border border-primary text-primary hover:bg-surface-3 disabled:opacity-50 disabled:cursor-not-allowed"
                title={isTracked(tracked, activeName)
                  ? 'Already in the Trainer tab’s Training Progress'
                  : 'Add to the Trainer tab’s Training Progress'}
                disabled={isTracked(tracked, activeName)}
                onClick={() => track(activeName)}
              >
                <Target size={14} />
                <span>{isTracked(tracked, activeName) ? 'Tracked' : 'Track'}</span>
              </button>
            </div>
          ) : null}
          detail={<ScenarioDetail scenarioName={activeName} scenarios={scenarios} />}
        />
      </div>
    </div>
  )
}

function ScenarioDetail({ scenarioName, scenarios }: { scenarioName: string; scenarios: ScenarioRecord[] }) {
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
        <li>Enable "Benchmark ranks" to shade the rank zones and thresholds of the benchmark currently open on the Benchmarks tab.</li>
      </ul>
    </div>
  )

  if (!scenarioName) return <div className="p-8 text-center text-secondary">Select a scenario to view details</div>

  return (
    <div className="space-y-4">
      <ScenarioMetricsPanel
        scenarioName={scenarioName}
        items={history}
        title="Historical Performance"
        info={metricsInfo}
        storageKeyPrefix="scenario"
      />

      <ScenarioPlaysPerDayChart items={history} scenarioName={scenarioName} days={30} />

      <PerformanceVsSensChart items={history} scenarioName={scenarioName} />
    </div>
  )
}

export default ScenariosPage
