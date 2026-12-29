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

export function sessionTimestamp(value: unknown): number | null {
  if (value == null || value === '') return null
  const parsed = typeof value === 'number' ? value : Number.isFinite(Number(value)) ? Number(value) : Date.parse(String(value))
  return Number.isFinite(parsed) ? parsed : null
}

export function sessionView(session: Session, nowMs: number, locale: string): SessionView {
  const start = sessionTimestamp(session.start)
  const end = sessionTimestamp(session.end)
  const date = start == null ? null : new Date(start)
  const duration = start == null || end == null ? '' : formatDuration(Math.max(0, end - start))
  return {
    session,
    displayName: date?.toLocaleString(locale, { dateStyle: 'full', timeStyle: 'short' }) ?? 'Unknown Session',
    dateLabel: date?.toLocaleDateString(locale) ?? String(session.start ?? ''),
    dateTitle: date?.toLocaleString(locale) ?? String(session.start ?? ''),
    timeLabel: date?.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' }) ?? '',
    summary: `${session.items.length} ${session.items.length === 1 ? 'run' : 'runs'}${duration ? `, ${duration}` : ''}`,
    ago: start == null ? '' : relativeAgoShort(start, nowMs),
    searchDate: date ? `${date.toLocaleDateString(locale)} ${date.toLocaleString(locale)}`.toLowerCase() : '',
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
