import { useNow } from '../../hooks/useNow'
import { sessionView, filterSessionViews, type SessionFilter } from '../../lib/sessionView'
import { selectedSessionId, sessionPick } from '../../lib/sessions'
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Dropdown } from '../../components/shared/Dropdown';
import { ListDetail, ResultRow } from '../../components/shared/ListDetail';
import { usePageState } from '../../hooks/usePageState';
import { useStore } from '../../hooks/useStore';
import { useUIState } from '../../hooks/useUIState';
import { getHighScores } from '../../lib/utils';
import { OverviewTab } from './tabs/Overview';
import { ProgressAllTab } from './tabs/ProgressAll';

export function SessionsPage() {
  const sessions = useStore(s => s.sessions)
  const allScenarios = useStore(s => s.scenarios)
  // The session the user picked, or null to follow the newest one. Not persisted,
  // so the app always opens on the newest session.
  const [pickedId, setPickedId] = usePageState<string | null>('pickedSession', null, { persist: false })
  const activeId = selectedSessionId(sessions, pickedId)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<SessionFilter>('all')
  const now = useNow()
  const locale = navigator.language
  const views = useMemo(() => sessions.map(session => sessionView(session, now, locale)), [sessions, now, locale])

  const activeView = views.find(view => view.session.id === activeId) ?? null
  const activeSession = activeView?.session ?? null

  const highScores = useMemo(() => getHighScores(allScenarios), [allScenarios])

  const filteredViews = useMemo(() => filterSessionViews(views, search, filter, highScores), [views, search, filter, highScores])

  const [tab, setTab] = useUIState<'overview' | 'progress'>('tabs:session', 'overview')
  const [sp, setSp] = useSearchParams()
  const [, setSelectedName] = usePageState<string>('selectedScenario', '', { scope: 'global' })
  const [, setAutoSelectLast] = usePageState<boolean>('autoSelectLast', true, { scope: 'global' })

  // When arriving with ?scenario=<name> (e.g. from the Benchmarks tab), open the
  // Progress (all) view with that scenario pre-selected, then clear the param.
  const scenarioParam = sp.get('scenario')
  useEffect(() => {
    if (!scenarioParam) return
    setSelectedName(scenarioParam)
    setAutoSelectLast(false)
    setTab('progress')
    const next = new URLSearchParams(sp)
    next.delete('scenario')
    setSp(next, { replace: true })
  }, [scenarioParam, setAutoSelectLast, setSelectedName, setSp, setTab, sp])

  return (
    <ListDetail
      id="sessions:recent"
      title="Sessions"
      search={search}
      filterKey={filter}
      onSearch={setSearch}
      filters={<>
        <Dropdown
          value={filter}
          onChange={value => setFilter(value as SessionFilter)}
          label="Filter"
          options={[
            { label: 'All Sessions', value: 'all' },
            { label: 'Includes High Score', value: 'highscore' },
            { label: '5+ Runs', value: '5' },
            { label: '10+ Runs', value: '10' },
            { label: '20+ Runs', value: '20' },
          ]}
        />
      </>}
      items={filteredViews}
      renderItem={(view) => (
        <ResultRow
          label={`${view.dateLabel} ${view.timeLabel}`}
          title={view.dateTitle}
          summary={view.summary}
          ago={view.ago}
          selected={activeId === view.session.id}
          onSelect={() => {
            setPickedId(sessionPick(sessions, view.session.id))
            setTab('overview')
          }}
        />
      )}
      emptyPlaceholder={<div className="p-3 text-sm text-secondary">No sessions match your filters.</div>}
      detailHeader={activeView || tab === 'progress' ? (
        <div className="flex items-center gap-3">
          <h2 className="flex-1 truncate text-lg font-semibold tracking-tight">
            {tab === 'progress' ? 'All sessions' : activeView?.displayName}
          </h2>
          {tab === 'overview' && <span className="hidden lg:block text-sm text-secondary">{activeView?.summary}</span>}
          <div className="flex shrink-0 gap-1 rounded-lg bg-surface p-1 text-xs font-semibold">
            {(['overview', 'progress'] as const).map(id =>
              <button key={id} aria-pressed={id === tab} onClick={() => setTab(id)}
                className="rounded-md px-3 py-1.5 text-secondary hover:text-primary aria-pressed:bg-surface-2 aria-pressed:text-primary aria-pressed:shadow-sm">
                {id === 'overview' ? 'Overview' : 'Progress (all)'}
              </button>
            )}
          </div>
        </div>
      ) : null}
      detail={tab === 'progress' ? <ProgressAllTab /> : activeSession ? <OverviewTab session={activeSession} /> :
        <div className="p-8 text-center text-secondary">Select a session to view details</div>}
    />
  )
}

export default SessionsPage
