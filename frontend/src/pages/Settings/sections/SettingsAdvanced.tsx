import { useState } from 'react';
import type { Settings } from '../../../types/ipc';
import { Field } from './Field';

type Props = {
  settings: Settings
  updateField: <K extends keyof Settings>(key: K, value: Settings[K]) => void
}

export function SettingsAdvanced({ settings, updateField }: Props) {
  const [showAdvanced, setShowAdvanced] = useState(false)

  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-secondary uppercase tracking-wider">Advanced</h3>
        <button
          onClick={() => setShowAdvanced(v => !v)}
          className="text-xs px-2 py-1 rounded bg-surface-2 border border-primary text-secondary hover:bg-surface-3"
        >
          {showAdvanced ? 'Hide' : 'Show'} advanced
        </button>
      </div>
      {showAdvanced && (
        <div className="space-y-3 p-3 rounded border border-primary bg-surface-2">
          <Field label="Steam install directory">
            <input
              value={settings.steamInstallDir || ''}
              onChange={e => updateField('steamInstallDir', e.target.value)}
              className="w-full px-2 py-1 rounded bg-surface-3 border border-primary"
            />
          </Field>
          <Field label="SteamID override (optional)">
            <input
              value={settings.steamIdOverride || ''}
              onChange={e => updateField('steamIdOverride', e.target.value)}
              placeholder="7656119..."
              className="w-full px-2 py-1 rounded bg-surface-3 border border-primary"
            />
          </Field>
          <Field label="Parse existing on start (max, 0 = unlimited)">
            <input
              type="number"
              value={settings.maxExistingOnStart}
              onChange={e => updateField('maxExistingOnStart', Math.max(0, Number(e.target.value)))}
              className="w-24 px-2 py-1 rounded bg-surface-3 border border-primary"
            />
          </Field>
        </div>
      )}
    </section>
  )
}
