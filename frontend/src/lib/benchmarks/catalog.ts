import type { CatalogStatus, CatalogSyncResult } from '../../types/ipc'

/** Emitted by the backend after a catalog sync or revert; keep in sync with constants.EventBenchmarkCatalogUpdated. */
export const BENCHMARK_CATALOG_UPDATED_EVENT = 'benchmark:catalog:updated'

/** Formats an RFC 3339 instant for display. A parameter so the helpers below stay pure. */
export type FormatInstant = (iso: string) => string

function countLabel(n: number): string {
  return `${n} benchmark${n === 1 ? '' : 's'}`
}

/** "Built-in · 135 benchmarks", or "Synced from evxl.app <when> · 136 benchmarks". */
export function describeCatalogStatus(status: CatalogStatus, formatInstant: FormatInstant): string {
  const origin = status.source === 'evxl' && status.syncedAt
    ? `Synced from evxl.app ${formatInstant(status.syncedAt)}`
    : 'Built-in'
  return `${origin} · ${countLabel(status.count)}`
}

/** "Added 62, updated 16, removed 1", naming only what happened; "Already up to date" when nothing did. */
export function describeSyncResult(result: CatalogSyncResult): string {
  const parts = [
    ['Added', result.added.length],
    ['updated', result.changed.length],
    ['removed', result.removed.length],
  ] as const
  const happened = parts.filter(([, n]) => n > 0).map(([verb, n]) => `${verb} ${n}`)
  if (happened.length === 0) return 'Already up to date'
  const sentence = happened.join(', ')
  return sentence.charAt(0).toUpperCase() + sentence.slice(1)
}
