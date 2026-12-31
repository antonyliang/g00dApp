import { useMemo, useSyncExternalStore } from 'react'
import { DEFAULT_MODIFIERS } from '../lib/analysis/scenarioModifiers'

const key = 'aimRating:scenarioModifiers:v1'
type Dictionary = { extras: string[]; updatedAt: string | null }

function snapshot(): string | null {
  try { return localStorage.getItem(key) } catch { return null }
}

function subscribe(onChange: () => void) {
  window.addEventListener(key, onChange)
  window.addEventListener('storage', onChange)
  return () => {
    window.removeEventListener(key, onChange)
    window.removeEventListener('storage', onChange)
  }
}

function readDictionary(raw: string | null): Dictionary {
  if (raw) {
    try {
      const value = JSON.parse(raw)
      if (Array.isArray(value?.extras) && value.extras.every((s: unknown) =>
        typeof s === 'string' && /^\p{L}{2,32}$/u.test(s))
        && typeof value.updatedAt === 'string' && Number.isFinite(Date.parse(value.updatedAt))) return value
    } catch { /* A manual refresh can replace invalid saved data. */ }
  }
  return { extras: [], updatedAt: null }
}

// Update subscribers only after persistence succeeds. Settings reports write errors.
function save(extras: string[]): void {
  localStorage.setItem(key, JSON.stringify({ extras: [...new Set(extras)].sort(), updatedAt: new Date().toISOString() }))
  window.dispatchEvent(new Event(key))
}

export function useScenarioModifiers() {
  const raw = useSyncExternalStore(subscribe, snapshot)
  return useMemo(() => {
    const { extras, updatedAt } = readDictionary(raw)
    return { modifiers: [...DEFAULT_MODIFIERS, ...extras], extras, updatedAt, save }
  }, [raw])
}
