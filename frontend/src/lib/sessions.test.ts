import { describe, expect, it } from 'vitest'
import type { ScenarioRecord } from '../types/ipc'
import { groupSessions, isSessionActive, mergeScenarioSnapshot, orderedScenarios, runWindow, selectedSessionId, sessionPick, upsertScenario } from './sessions'
import { initialSessionState, sessionReducer } from './sessionStore'

const run = (end: string, start = '11:59:00', filePath = end): ScenarioRecord => ({ filePath, fileName: filePath, stats: { 'Date Played': end, 'Challenge Start': start, Duration: 60 }, events: [] })

describe('run windows', () => {
  it('rolls a midnight start back in the original offset', () => {
    const value = runWindow(run('2026-10-24T00:00:30+07:00', '23:59:30'))!
    expect(value.start).toBe('2026-10-23T23:59:30+07:00')
    expect(Date.parse(value.end) - Date.parse(value.start)).toBe(60_000)
  })
  it('uses a finite duration fallback and rejects invalid end dates', () => {
    expect(runWindow(run('invalid'))).toBeNull()
    expect(runWindow(run('2026-10-24T12:00:00Z', 'invalid'))?.start).toBe('2026-10-24T11:59:00.000Z')
    expect(runWindow(run('2026-10-24T12:00:00Z'))?.start).toBe('2026-10-24T11:59:00Z')
    const invalidDuration = run('2026-10-24T12:00:00Z', 'invalid')
    invalidDuration.stats.Duration = Number.MAX_VALUE
    expect(runWindow(invalidDuration)?.start).toBe('2026-10-24T11:59:00.000Z')
    invalidDuration.stats['Challenge Start'] = '11:59:00'
    expect(runWindow(invalidDuration)?.start).toBe('2026-10-24T11:59:00Z')
  })
})

describe('ordered ingestion and grouping', () => {
  const newest = run('2026-10-24T12:00:00Z')
  const middle = run('2026-10-24T11:50:00Z', '11:49:00')
  const oldest = run('2026-10-24T10:00:00Z', '09:59:00')
  it('deduplicates, orders and upserts late imports without mutating input', () => {
    const input = [oldest, newest, newest]
    expect(orderedScenarios(input)).toEqual([newest, oldest])
    expect(input).toEqual([oldest, newest, newest])
    const inserted = upsertScenario([newest, oldest], middle)
    expect(inserted).toEqual([newest, middle, oldest])
    expect(upsertScenario(inserted, middle)).toBe(inserted)
    const changed = { ...middle, stats: { ...middle.stats, Score: 123 } }
    expect(upsertScenario(inserted, changed)).toEqual([newest, changed, oldest])
    expect(upsertScenario(inserted, run('invalid'))).toBe(inserted)
  })
  it('keeps live updates when an older initial snapshot arrives', () => {
    const updated = { ...newest, stats: { ...newest.stats, Score: 123 } }
    expect(mergeScenarioSnapshot([newest, oldest], [updated, middle])).toEqual([updated, middle, oldest])
  })
  it('groups only adjacent runs inside the gap', () => {
    const groups = groupSessions([newest, middle, oldest], 30)
    expect(groups.map(group => group.items.length)).toEqual([2, 1])
    expect(selectedSessionId(groups, groups[1].id)).toBe(groups[1].id)
    expect(selectedSessionId(groups, 'gone')).toBe(groups[0].id)
    expect(selectedSessionId([], null)).toBeNull()
  })
  it('follows the newest session until an older one is picked', () => {
    const before = groupSessions([middle, oldest], 30)
    const after = groupSessions([run('2026-10-24T14:00:00Z', '13:59:00'), middle, oldest], 30)
    const following = sessionPick(before, before[0].id)
    expect(selectedSessionId(after, following)).toBe(after[0].id)
    const older = sessionPick(before, before[1].id)
    expect(selectedSessionId(after, older)).toBe(before[1].id)
  })
  it('starts a new group when a run lands exactly at the gap', () => {
    const boundary = run('2026-10-24T11:40:00Z', '11:39:00')
    const inside = run('2026-10-24T11:40:01Z', '11:39:01')
    expect(groupSessions([newest, boundary], 20).map(group => group.items)).toEqual([[newest], [boundary]])
    expect(groupSessions([newest, inside], 20).map(group => group.items)).toEqual([[newest, inside]])
  })
  it('expires the active predicate exactly at the deadline', () => {
    const session = groupSessions([newest], 30)[0]
    const end = Date.parse(session.end)
    expect(isSessionActive(session, 30, end + 30 * 60_000 - 1)).toBe(true)
    expect(isSessionActive(session, 30, end + 30 * 60_000)).toBe(false)
    expect(isSessionActive(session, 30, end - 1)).toBe(false)
    expect(isSessionActive(undefined, 30, end)).toBe(false)
  })
  it('reduces every action without changing prior state', () => {
    let state = sessionReducer(initialSessionState, { type: 'set', items: [oldest, newest] })
    const previous = state
    state = sessionReducer(state, { type: 'add', item: middle })
    state = sessionReducer(state, { type: 'update', item: { ...middle, stats: { ...middle.stats, Score: 123 } } })
    state = sessionReducer(state, { type: 'merge', items: [oldest] })
    state = sessionReducer(state, { type: 'incNew' })
    expect(state.newScenarios).toBe(1)
    expect(sessionReducer(state, { type: 'resetNew' }).newScenarios).toBe(0)
    expect(sessionReducer(state, { type: 'setGap', minutes: NaN }).sessionGapMinutes).toBe(20)
    expect(sessionReducer(state, { type: 'setGap', minutes: 4.8 }).sessionGapMinutes).toBe(4)
    expect(previous.scenarios).toEqual([newest, oldest])
  })
})
