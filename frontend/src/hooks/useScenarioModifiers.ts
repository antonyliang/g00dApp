import { useMemo, useSyncExternalStore } from 'react'
import { normalizeScenarioKey } from '../lib/utils'
import { DEFAULT_MODIFIERS, STANDALONE_PREFIX, type FamilyOverrides } from '../lib/analysis/scenarioModifiers'

const key = 'aimRating:scenarioModifiers:v1'
const overridesKey = 'aimRating:familyOverrides:v1'
type Dictionary = { extras: string[]; updatedAt: string | null }

function snapshot(): string | null {
  try { return localStorage.getItem(key) } catch { return null }
}

function overridesSnapshot(): string | null {
  try { return localStorage.getItem(overridesKey) } catch { return null }
}

function subscribe(onChange: () => void) {
  window.addEventListener(key, onChange)
  window.addEventListener(overridesKey, onChange)
  window.addEventListener('storage', onChange)
  return () => {
    window.removeEventListener(key, onChange)
    window.removeEventListener(overridesKey, onChange)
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

function readOverrides(raw: string | null): FamilyOverrides {
  if (!raw) return {}
  try {
    const value = JSON.parse(raw)
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
    return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, string | null] => {
      const [name, family] = entry
      if (!name || name !== normalizeScenarioKey(name)) return false
      return family === null || (typeof family === 'string' && !!family.trim() && !family.startsWith(STANDALONE_PREFIX))
    }))
  } catch { return {} }
}

function saveOverrides(overrides: FamilyOverrides): void {
  localStorage.setItem(overridesKey, JSON.stringify(overrides))
  window.dispatchEvent(new Event(overridesKey))
}

// Update subscribers only after persistence succeeds. Settings reports write errors.
function save(extras: string[]): void {
  localStorage.setItem(key, JSON.stringify({ extras: [...new Set(extras)].sort(), updatedAt: new Date().toISOString() }))
  window.dispatchEvent(new Event(key))
}

export function useScenarioModifiers() {
  const raw = useSyncExternalStore(subscribe, snapshot)
  const rawOverrides = useSyncExternalStore(subscribe, overridesSnapshot)
  const overrides = useMemo(() => readOverrides(rawOverrides), [rawOverrides])
  const dictionary = useMemo(() => {
    const { extras, updatedAt } = readDictionary(raw)
    return { modifiers: [...DEFAULT_MODIFIERS, ...extras], extras, updatedAt, save }
  }, [raw])
  return { ...dictionary, overrides, saveOverrides }
}
