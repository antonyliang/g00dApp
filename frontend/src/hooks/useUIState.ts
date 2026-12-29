import { useCallback, useRef, useSyncExternalStore } from 'react'

// Centralized UI-state persistence for the app.
// Use this for view-layer preferences (selected tabs, panel sizes, toggles).
// Domain data (scenarios, sessions, etc.) stays in store/store.tsx.
//
// State is keyed by `key` in a module-level store so every component using the
// same key shares one LIVE value (not just a snapshot read from localStorage at
// mount). This is what lets "global"-scoped keys (e.g. the selected scenario or
// the auto-select toggle, shared across the Sessions/Scenarios tabs) update each
// other immediately. Without it, one component setting the value wouldn't reach
// an already-mounted sibling until a remount — the stale-read race that let the
// auto-select effect clobber a scenario opened from the Benchmarks tab.

type Entry = { value: unknown; listeners: Set<() => void> }
const store = new Map<string, Entry>()

function getEntry<T>(key: string, initial: T, persisted: boolean): Entry {
  let entry = store.get(key)
  if (!entry) {
    let value: T = initial
    if (persisted) {
      try {
        const raw = localStorage.getItem(key)
        if (raw != null) value = JSON.parse(raw) as T
      } catch { /* ignore */ }
    }
    entry = { value, listeners: new Set() }
    store.set(key, entry)
  }
  return entry
}

let localKeySeq = 0

export type UIStateOptions = {
  /** Set to false to share a value while the app runs but forget it on restart. */
  persist?: boolean
}

export function useUIState<T>(key: string | undefined | null, initial: T, { persist = true }: UIStateOptions = {}) {
  // When no key is given, fall back to isolated per-instance state (not shared,
  // not persisted) so the hook still behaves like a plain useState.
  const fallbackKeyRef = useRef<string>()
  if (!fallbackKeyRef.current) fallbackKeyRef.current = `__local__:${++localKeySeq}`
  const persisted = key != null && persist
  const effectiveKey = key ?? fallbackKeyRef.current

  const subscribe = useCallback((onChange: () => void) => {
    const entry = getEntry(effectiveKey, initial, persisted)
    entry.listeners.add(onChange)
    return () => { entry.listeners.delete(onChange) }
    // `initial` is intentionally omitted: the entry is created once (first reader
    // wins); re-subscribing on every `initial` identity change would thrash it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveKey, persisted])

  const getSnapshot = useCallback(
    (): T => getEntry(effectiveKey, initial, persisted).value as T,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [effectiveKey, persisted],
  )

  const state = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)

  const setState = useCallback((value: T | ((prev: T) => T)) => {
    const entry = getEntry(effectiveKey, initial, persisted)
    const prev = entry.value as T
    const next = typeof value === 'function' ? (value as (p: T) => T)(prev) : value
    if (Object.is(prev, next)) return
    entry.value = next
    if (persisted) {
      try {
        localStorage.setItem(effectiveKey, JSON.stringify(next))
      } catch { /* ignore */ }
    }
    entry.listeners.forEach(l => l())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveKey, persisted])

  return [state, setState] as const
}
