import { useEffect, useState } from 'react'
import { EventsOn } from '../../wailsjs/runtime'
import { BENCHMARK_CATALOG_UPDATED_EVENT } from '../lib/benchmarks/catalog'

/**
 * A number that goes up each time the benchmark catalog is synced or reverted.
 * Add it to the dependencies of an effect that loads the catalog, and the
 * effect reloads it — so a sync shows up without restarting the app.
 */
export function useBenchmarkCatalogRevision(): number {
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    const off = EventsOn(BENCHMARK_CATALOG_UPDATED_EVENT, () => setRevision(r => r + 1))
    return () => {
      try { off() } catch { /* ignore */ }
    }
  }, [])
  return revision
}
