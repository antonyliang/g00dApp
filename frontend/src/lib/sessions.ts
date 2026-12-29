import type { Session } from '../types/domain'
import type { ScenarioRecord } from '../types/ipc'

export function runWindow(record: ScenarioRecord): { start: string; end: string } | null {
  const end = String(record.stats['Date Played'] ?? '')
  const endMs = Date.parse(end)
  if (!Number.isFinite(endMs)) return null
  const time = String(record.stats['Challenge Start'] ?? '')
  const suffix = end.match(/([+-]\d{2}:\d{2}|Z)$/)?.[0] ?? 'Z'
  const datePart = end.split('T')[0]
  const start = `${datePart}T${time}${suffix}`
  const candidate = /^\d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(time) ? Date.parse(start) : NaN
  if (!Number.isFinite(candidate)) {
    const duration = Number(record.stats.Duration)
    const requestedStart = endMs - duration * 1000
    const fallbackMs = Number.isFinite(duration) && duration > 0 && Number.isFinite(requestedStart) && Math.abs(requestedStart) <= 8.64e15
      ? requestedStart : Math.max(-8.64e15, endMs - 60_000)
    const fallback = new Date(fallbackMs).toISOString()
    return { start: fallback, end }
  }
  if (candidate <= endMs) return { start, end }
  // Move the calendar date in the run's own offset, rather than in the host timezone.
  const previousDay = new Date(`${datePart}T00:00:00Z`)
  previousDay.setUTCDate(previousDay.getUTCDate() - 1)
  return { start: `${previousDay.toISOString().slice(0, 10)}T${time}${suffix}`, end }
}

function compareRuns(a: ScenarioRecord, b: ScenarioRecord): number {
  return Date.parse(String(b.stats['Date Played'])) - Date.parse(String(a.stats['Date Played'])) || a.filePath.localeCompare(b.filePath)
}

export function orderedScenarios(items: readonly ScenarioRecord[]): ScenarioRecord[] {
  const unique = new Map<string, ScenarioRecord>()
  for (const item of items) {
    if (!unique.has(item.filePath) && Number.isFinite(Date.parse(String(item.stats['Date Played'])))) unique.set(item.filePath, item)
  }
  return [...unique.values()].sort(compareRuns)
}

export function upsertScenario(items: readonly ScenarioRecord[], item: ScenarioRecord): ScenarioRecord[] {
  if (!Number.isFinite(Date.parse(String(item.stats['Date Played'])))) return items as ScenarioRecord[]
  const existing = items.findIndex(value => value.filePath === item.filePath)
  if (existing >= 0 && items[existing] === item) return items as ScenarioRecord[]
  const next = existing < 0 ? [...items] : items.filter(value => value.filePath !== item.filePath)
  let low = 0, high = next.length
  while (low < high) {
    const mid = (low + high) >>> 1
    if (compareRuns(next[mid], item) <= 0) low = mid + 1
    else high = mid
  }
  return [...next.slice(0, low), item, ...next.slice(low)]
}

export function mergeScenarioSnapshot(snapshot: readonly ScenarioRecord[], current: readonly ScenarioRecord[]): ScenarioRecord[] {
  return orderedScenarios([...current, ...snapshot])
}

/** Input is ordered by ingestion; stateful grouping deliberately remains a single pass. */
export function groupSessions(items: readonly ScenarioRecord[], gapMinutes: number): Session[] {
  const groups: ScenarioRecord[][] = []
  let lastMs = 0
  for (const item of items) {
    const window = runWindow(item)
    if (!window) continue
    const endMs = Date.parse(window.end)
    if (!groups.length || lastMs - endMs >= gapMinutes * 60_000) groups.push([])
    groups[groups.length - 1].push(item)
    lastMs = endMs
  }
  return groups.map(group => {
    const oldest = runWindow(group[group.length - 1])!
    const newest = runWindow(group[0])!
    const id = `sess-${Date.parse(oldest.start)}`
    return { id, start: oldest.start, end: newest.end, items: group }
  })
}

export function isSessionActive(session: Session | undefined, gapMinutes: number, nowMs: number): boolean {
  const endMs = session ? Date.parse(session.end) : NaN
  return Number.isFinite(endMs) && nowMs >= endMs && nowMs < endMs + gapMinutes * 60_000
}

/** The picked session while it exists, else the newest. A null pick follows the newest session. */
export function selectedSessionId(sessions: readonly Session[], selected: string | null): string | null {
  return selected && sessions.some(session => session.id === selected) ? selected : sessions[0]?.id ?? null
}

/** What to remember for an explicit pick: choosing the newest session means following it. */
export function sessionPick(sessions: readonly Session[], id: string): string | null {
  return id === sessions[0]?.id ? null : id
}
