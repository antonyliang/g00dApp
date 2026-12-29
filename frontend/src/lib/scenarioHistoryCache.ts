import type { ScenarioRecord } from '../types/ipc'
import { normalizeScenarioKey } from './utils'

type Snapshot = { records: ScenarioRecord[]; loading: boolean; error?: string }
const empty: Snapshot = { records: [], loading: false }
type Entry = { snapshot: Snapshot; token: number }

/** Effectful cache: generations prevent obsolete requests from publishing either state or cached data. */
export function createScenarioHistoryCache(fetchHistory: (name: string) => Promise<ScenarioRecord[]>) {
  const entries = new Map<string, Entry>()
  const listeners = new Map<string, Set<() => void>>()
  let token = 0
  const emit = (name: string) => listeners.get(name)?.forEach(listener => listener())
  const snapshot = (name: string): Snapshot => entries.get(name)?.snapshot ?? empty
  const load = (name: string) => {
    if (!name || entries.has(name)) return
    const entry: Entry = { snapshot: { records: [], loading: true }, token: ++token }
    entries.set(name, entry)
    emit(name)
    void fetchHistory(name).then(records => {
      if (entries.get(name)?.token !== entry.token) return
      entries.set(name, { ...entry, snapshot: { records, loading: false } })
      emit(name)
    }, error => {
      if (entries.get(name)?.token !== entry.token) return
      // Failed loads may be retried after remount/invalidation.
      entries.set(name, { ...entry, snapshot: { records: [], loading: false, error: String(error) } })
      emit(name)
    })
  }
  const refresh = (name: string) => {
    entries.delete(name)
    emit(name)
    if (listeners.get(name)?.size) load(name)
  }
  const knownNames = () => [...new Set([...entries.keys(), ...listeners.keys()])]
  // A run arrives under its local name, but its history may be cached under the
  // benchmark's spelling of that name.
  const invalidate = (name: string) => {
    const key = normalizeScenarioKey(name)
    knownNames().filter(known => normalizeScenarioKey(known) === key).forEach(refresh)
  }
  return {
    snapshot,
    load,
    subscribe(name: string, listener: () => void) {
      const set = listeners.get(name) ?? new Set<() => void>()
      set.add(listener)
      listeners.set(name, set)
      // A failed previous request is retried when a view opens again.
      if (entries.get(name)?.snapshot.error) entries.delete(name)
      return () => {
        set.delete(listener)
        if (!set.size) listeners.delete(name)
      }
    },
    invalidate,
    clear() {
      const names = knownNames()
      entries.clear()
      for (const name of names) { emit(name); if (listeners.get(name)?.size) load(name) }
    },
  }
}
