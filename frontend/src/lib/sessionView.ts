import type { Session } from '../types/domain'
import { formatDuration, relativeAgoShort, getScenarioName } from './utils'

export type SessionFilter = 'all' | 'highscore' | '5' | '10' | '20'
export type SessionView = {
  session: Session
  displayName: string
  dateLabel: string
  dateTitle: string
  timeLabel: string
  summary: string
  ago: string
  searchDate: string
}

/** `groupSessions` only makes sessions whose start and end are valid dates. */
export function sessionView(session: Session, nowMs: number, locale: string): SessionView {
  const start = Date.parse(session.start)
  const date = new Date(start)
  const dateLabel = date.toLocaleDateString(locale)
  const dateTitle = date.toLocaleString(locale)
  return {
    session,
    displayName: date.toLocaleString(locale, { dateStyle: 'full', timeStyle: 'short' }),
    dateLabel,
    dateTitle,
    timeLabel: date.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' }),
    summary: `${session.items.length} ${session.items.length === 1 ? 'run' : 'runs'}, ${formatDuration(Date.parse(session.end) - start)}`,
    ago: relativeAgoShort(start, nowMs),
    searchDate: `${dateLabel} ${dateTitle}`.toLowerCase(),
  }
}

export function filterSessionViews(views: readonly SessionView[], query: string, filter: SessionFilter, highScores: ReadonlyMap<string, number>): SessionView[] {
  const text = query.trim().toLowerCase()
  return views.filter(view => {
    const session = view.session
    const matchesFilter = filter === 'all' || (filter === 'highscore'
      ? session.items.some(item => {
        const best = highScores.get(getScenarioName(item))
        return best !== undefined && Number(item.stats.Score) >= best
      })
      : session.items.length >= Number(filter))
    return matchesFilter && (!text || view.searchDate.includes(text)
      || session.items.some(item => getScenarioName(item).toLowerCase().includes(text)))
  })
}
