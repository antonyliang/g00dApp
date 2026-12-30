import { RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useBenchmarkCatalogRevision } from '../../../hooks/useBenchmarkCatalogRevision';
import { Button } from '../../../components/shared/Button';
import { ConfirmModal } from '../../../components/shared/ConfirmModal';
import { describeCatalogStatus, describeSyncResult } from '../../../lib/benchmarks/catalog';
import { getBenchmarkCatalogStatus, resetBenchmarkCatalog, syncBenchmarkCatalog } from '../../../lib/internal';
import type { CatalogStatus, CatalogSyncResult } from '../../../types/ipc';

const formatInstant = (iso: string) => new Date(iso).toLocaleString()

/**
 * Syncs the benchmark catalog from evxl.app's master list, so new benchmarks
 * appear without an app update. Acts immediately rather than through Save: a
 * sync is a download, not a setting.
 */
export function SettingsBenchmarkCatalog() {
  const [status, setStatus] = useState<CatalogStatus | null>(null)
  const [busy, setBusy] = useState<'syncing' | 'reverting' | null>(null)
  const [result, setResult] = useState<CatalogSyncResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [confirmRevert, setConfirmRevert] = useState(false)

  // Startup sync can finish while Settings is open. Ignore a slower status
  // response from before the backend announced a new catalog.
  const revision = useBenchmarkCatalogRevision()
  useEffect(() => {
    let cancelled = false
    getBenchmarkCatalogStatus()
      .then(current => { if (!cancelled) setStatus(current) })
      .catch(() => { if (!cancelled) setStatus(null) })
    return () => { cancelled = true }
  }, [revision])

  const sync = async () => {
    setBusy('syncing')
    setError(null)
    setResult(null)
    try {
      setResult(await syncBenchmarkCatalog())
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(null)
    }
  }

  const revert = async () => {
    setBusy('reverting')
    setError(null)
    setResult(null)
    try {
      await resetBenchmarkCatalog()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(null)
    }
  }

  return (
    <section className="space-y-3">
      <h3 className="text-sm font-semibold text-secondary uppercase tracking-wider">Benchmarks</h3>
      <div className="space-y-3 p-3 rounded border border-primary bg-surface-2">
        <div className="flex items-center gap-3">
          <div className="w-48 text-sm text-primary">Benchmark catalog</div>
          <div className="flex-1 min-w-0 text-sm text-secondary">
            {status ? describeCatalogStatus(status, formatInstant) : '—'}
          </div>
          <div className="shrink-0 flex items-center gap-2">
            {status?.source === 'evxl' && (
              <Button variant="ghost" onClick={() => setConfirmRevert(true)} disabled={busy != null}>
                {busy === 'reverting' ? 'Reverting…' : 'Revert to built-in'}
              </Button>
            )}
            <Button variant="primary" onClick={sync} disabled={busy != null} title="Download the current benchmark list from evxl.app">
              <RefreshCw size={14} className={`mr-1.5 ${busy === 'syncing' ? 'animate-spin' : ''}`} />
              {busy === 'syncing' ? 'Syncing…' : 'Sync now'}
            </Button>
          </div>
        </div>
        <div className="text-xs text-secondary">
          The catalog syncs from evxl.app at startup. Use Sync now to check again.
          Benchmarks evxl.app no longer lists are removed, and so are their favorites.
        </div>

        {error && (
          <div className="text-sm text-danger" role="alert">Sync failed: {error}</div>
        )}

        {result && (
          <div className="text-sm text-primary space-y-1" role="status">
            <div>{describeSyncResult(result)}.</div>
            <NameList label="Added" names={result.added} />
            <NameList label="Updated" names={result.changed} />
            <NameList label="Removed" names={result.removed} />
          </div>
        )}
      </div>

      {confirmRevert && (
        <ConfirmModal
          onClose={() => setConfirmRevert(false)}
          onConfirm={revert}
          title="Revert benchmark catalog"
          confirmLabel="Revert"
          message={
            <>
              Discard the catalog synced from evxl.app and go back to the one built into this
              version of the app? Benchmarks added by the sync disappear, along with their favorites. The catalog will sync again at startup.
            </>
          }
        />
      )}
    </section>
  )
}

/** A collapsed list of benchmark names; nothing when there are none. */
function NameList({ label, names }: { label: string; names: string[] }) {
  if (names.length === 0) return null
  return (
    <details className="text-xs text-secondary">
      <summary className="cursor-pointer select-none">{label} ({names.length})</summary>
      <ul className="mt-1 pl-5 list-disc columns-2 gap-6">
        {names.map(n => <li key={n} className="break-inside-avoid">{n}</li>)}
      </ul>
    </details>
  )
}

function errorMessage(e: unknown): string {
  if (e instanceof Error) return e.message
  return String(e ?? 'unknown error')
}
