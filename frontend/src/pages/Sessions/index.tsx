import { useNow } from '../../hooks/useNow'
import { sessionView, filterSessionViews, type SessionFilter } from '../../lib/sessionView'
import { selectedSessionId, sessionPick } from '../../lib/sessions'
import { ListFilter, Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Dropdown } from '../../components/shared/Dropdown';
import { Input } from '../../components/shared/Input';
import { ListDetail } from '../../components/shared/ListDetail';
import { Tabs } from '../../components/shared/Tabs';
import { usePageState } from '../../hooks/usePageState';
import { useStore } from '../../hooks/useStore';
import { useUIState } from '../../hooks/useUIState';
import { getHighScores } from '../../lib/utils';
import type { Session } from '../../types/domain';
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
  const [showFilters, setShowFilters] = useState(false)

  const activeView = views.find(view => view.session.id === activeId) ?? null
  const activeSession = activeView?.session ?? null

  const highScores = useMemo(() => getHighScores(allScenarios), [allScenarios])

  const filteredViews = useMemo(() => filterSessionViews(views, search, filter, highScores), [views, search, filter, highScores])

  const hasFilters = search.trim().length > 0 || filter !== 'all'

  return (
    <div className="space-y-4 h-full flex flex-col p-4">
      <div className="flex-1 min-h-0">
        <ListDetail
          id="sessions:recent"
          title="Recent Sessions"
          actions={
            <button
              className={`p-1 rounded hover:bg-surface-3 ${hasFilters ? 'text-accent' : showFilters ? 'text-primary' : 'text-secondary'}`}
              title="Filter"
              onClick={() => setShowFilters(!showFilters)}
            >
              <ListFilter size={14} />
            </button>
          }
          listHeader={showFilters ? (
            <div className="p-2 space-y-2">
              <Input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search sessions..."
                icon={<Search size={14} />}
                autoFocus
                fullWidth
                size="sm"
              />
              <div>
                <div className="text-xs text-secondary mb-1">Filter By</div>
                <Dropdown
                  value={filter}
                  onChange={value => setFilter(value as SessionFilter)}
                  fullWidth
                  options={[
                    { label: 'All Sessions', value: 'all' },
                    { label: 'Includes High Score', value: 'highscore' },
                    { label: '5+ Runs', value: '5' },
                    { label: '10+ Runs', value: '10' },
                    { label: '20+ Runs', value: '20' },
                  ]}
                />
              </div>
            </div>
          ) : null}
          items={filteredViews}
          getKey={(view) => view.session.id}
          renderItem={(view) => {
            const sess = view.session
            return (
              <button key={sess.id} onClick={() => setPickedId(sessionPick(sessions, sess.id))} className={`w-full text-left p-2 rounded border ${activeId === sess.id ? 'bg-surface-3 border-primary' : 'border-primary hover:bg-surface-3'}`}>
                <div className="flex justify-between items-center">
                  <div className="font-medium text-primary flex items-center gap-2">
                    <span title={view.dateTitle}>{view.dateLabel}</span>
                  </div>
                  <div className="text-xs text-secondary ml-2 whitespace-nowrap text-right">{view.timeLabel}</div>
                </div>
                <div className="text-xs text-secondary flex justify-between items-center">
                  <span>{view.summary}</span>
                  <span className="whitespace-nowrap text-right">{view.ago}</span>
                </div>
              </button>
            )
          }}
          emptyPlaceholder={<div className="p-3 text-sm text-secondary">No sessions match your filters.</div>}
          detailHeader={activeView ? <div className="text-base font-medium text-primary truncate">{activeView.displayName}</div> : null}
          detail={<SessionDetail session={activeSession} />}
        />
      </div>
    </div>
  )
}

function SessionDetail({ session }: { session: Session | null }) {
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
  }, [scenarioParam])

  if (!session) return <div className="p-8 text-center text-secondary">Select a session to view details</div>

  const tabs = [
    { id: 'overview', label: 'Overview', content: <OverviewTab session={session} /> },
    { id: 'progress', label: 'Progress (all)', content: <ProgressAllTab /> },
  ]

  return <Tabs tabs={tabs} active={tab} onChange={(id) => setTab(id as any)} />
}

export default SessionsPage
