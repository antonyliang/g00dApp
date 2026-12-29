import { useEffect, useState } from 'react';
import { MISSING_STR } from '../../../lib/constants';
import { getVersion } from '../../../lib/internal';

export function SettingsUpdates() {
  const [currentVersion, setCurrentVersion] = useState<string>("")

  useEffect(() => {
    getVersion().then(v => setCurrentVersion(String(v || ''))).catch(() => setCurrentVersion(''))
  }, [])

  return (
    <section className="space-y-3">
      <h3 className="text-sm font-semibold text-secondary uppercase tracking-wider">About</h3>
      <div className="space-y-3 p-3 rounded border border-primary bg-surface-2">
        <div className="text-sm text-secondary">
          Current version: <span className="text-primary">v{currentVersion || MISSING_STR}</span>
        </div>
      </div>
    </section>
  )
}
