import { describe, expect, it } from 'vitest'
import type { Session } from '../types/domain'
import { filterSessionViews, sessionTimestamp, sessionView } from './sessionView'
import { relativeAgoShort } from './utils'
const current: Session = { id: 'A', start: '2026-10-24T12:00:00Z', end: '2026-10-24T12:01:00Z', items: [{ filePath: 'A', fileName: 'A', stats: { Scenario: 'Alpha', Score: 100 }, events: [] }] }
const now = Date.parse(current.end)
describe('session projections', () => {
  it('uses one timestamp contract for epoch values, strings, ISO dates and invalid input', () => {
    expect(sessionTimestamp('')).toBeNull()
    expect(sessionTimestamp(null)).toBeNull()
    expect(sessionTimestamp('invalid')).toBeNull()
    expect(sessionTimestamp(123)).toBe(123)
    expect(sessionTimestamp('123')).toBe(123)
    expect(sessionTimestamp(current.end)).toBe(now)
    const view = sessionView(current, now, 'en-US')
    expect(view.summary).toBe('1 run, 1m')
    expect(sessionView({ ...current, items: [...current.items, ...current.items] }, now, 'en-US').summary).toBe('2 runs, 1m')
    expect(view.ago).toBe('1 min ago')
    expect(view.displayName).toContain('2026')
    expect(sessionView({ ...current, start: 'broken' }, now, 'en-US')).toMatchObject({ displayName: 'Unknown Session', timeLabel: '', summary: '1 run' })
  })
  it('filters by dates, scenarios, minimum runs and personal bests without mutating views', () => {
    const view = sessionView(current, now, 'en-US')
    const list = [view]
    expect(filterSessionViews(list, 'alpha', 'all', new Map())).toEqual(list)
    expect(filterSessionViews(list, '2026', 'all', new Map())).toEqual(list)
    expect(filterSessionViews(list, 'absent', 'all', new Map())).toEqual([])
    expect(filterSessionViews(list, '', '5', new Map())).toEqual([])
    expect(filterSessionViews(list, '', 'highscore', new Map([['Alpha', 100]]))).toEqual(list)
    expect(filterSessionViews(list, '', 'highscore', new Map([['Alpha', 101]]))).toEqual([])
    expect(list[0]).toBe(view)
  })
  it('formats explicit relative clock boundaries reproducibly', () => {
    expect(relativeAgoShort(now, now)).toBe('now')
    expect(relativeAgoShort(now + 1, now)).toBe('just now')
    expect(relativeAgoShort(now - 60_000, now)).toBe('1 min ago')
    expect(relativeAgoShort(now - 3_600_000, now)).toBe('1 hr ago')
    expect(relativeAgoShort(now - 86_400_000, now)).toBe('1 d ago')
    expect(relativeAgoShort(undefined, now)).toBe('')
    expect(relativeAgoShort('broken', now)).toBe('broken')
  })
})
