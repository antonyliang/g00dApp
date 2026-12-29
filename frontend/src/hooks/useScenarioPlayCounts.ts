import { useEffect, useState } from 'react'
import { EventsOn } from '../../wailsjs/runtime'
import { getScenarioPlayCounts } from '../lib/internal'

/**
 * useScenarioPlayCounts returns a name->total-play-count map sourced from
 * Watcher.GetPlayCounts (the same on-disk filename scan the Benchmarks tab uses),
 * so counts reflect every recorded play rather than the bounded in-memory store.
 *
 * The map refreshes when a new run is parsed ('scenario:added') so counts stay
 * live as the user plays. Callers should fall back to a store-derived count for
 * names missing from the map (or while the first fetch is in flight).
 */
export function useScenarioPlayCounts(): Map<string, number> {
  const [counts, setCounts] = useState<Map<string, number>>(new Map())

  useEffect(() => {
    let cancelled = false

    const refresh = () => {
      getScenarioPlayCounts()
        .then(obj => { if (!cancelled) setCounts(new Map(Object.entries(obj))) })
        .catch(() => { /* ignore */ })
    }

    refresh()
    const offAdd = EventsOn('scenario:added', refresh)

    return () => {
      cancelled = true
      try { offAdd() } catch { /* ignore */ }
    }
  }, [])

  return counts
}
