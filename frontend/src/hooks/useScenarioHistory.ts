import { useCallback, useEffect, useSyncExternalStore } from 'react'
import { getScenarioHistory } from '../lib/internal'
import { createScenarioHistoryCache } from '../lib/scenarioHistoryCache'
import { recordsUnderName } from '../lib/scenarioSelection'
import type { ScenarioRecord } from '../types/ipc'

const history = createScenarioHistoryCache(
  name => getScenarioHistory(name).then(records => recordsUnderName(records, name)),
)
export const invalidateScenarioHistory = history.invalidate
export const clearScenarioHistory = history.clear

/** Full histories share a cache; app-level events invalidate every affected key. */
export function useScenarioHistory(scenarioName: string, fallback: ScenarioRecord[] = []) {
  const subscribe = useCallback((listener: () => void) => history.subscribe(scenarioName, listener), [scenarioName])
  const getSnapshot = useCallback(() => history.snapshot(scenarioName), [scenarioName])
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  useEffect(() => { history.load(scenarioName) }, [scenarioName])
  return { records: snapshot.records.length ? snapshot.records : fallback, loading: snapshot.loading, error: snapshot.error }
}
