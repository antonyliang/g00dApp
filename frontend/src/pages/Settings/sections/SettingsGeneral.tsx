import { Dropdown } from '../../../components/shared/Dropdown';
import { validSteamId } from '../../../lib/steamId';
import { setAutostart } from '../../../lib/internal';
import type { Settings } from '../../../types/ipc';
import { Field } from './Field';

type Props = {
  settings: Settings
  updateField: <K extends keyof Settings>(key: K, value: Settings[K]) => void
}

export function SettingsGeneral({ settings, updateField }: Props) {
  const invalidId = !validSteamId(settings.steamIdOverride)
  const handleAutostartChange = async (enabled: boolean) => {
    try {
      await setAutostart(enabled)
      updateField('autostartEnabled', enabled)
    } catch (e) {
      console.error('SetAutostart error:', e)
      alert('Failed to update autostart: ' + (e as Error)?.message)
    }
  }

  return (
    <section className="space-y-3">
      <h3 className="text-sm font-semibold text-secondary uppercase tracking-wider">General</h3>
      <div className="space-y-3 p-3 rounded border border-primary bg-surface-2">
        <Field label="Stats directory">
          <input
            value={settings.statsDir}
            onChange={e => updateField('statsDir', e.target.value)}
            className="w-full px-2 py-1 rounded bg-surface-3 border border-primary"
          />
        </Field>
        <Field label="Steam ID override">
          <input
            required
            autoFocus={invalidId}
            inputMode="numeric"
            autoComplete="off"
            aria-invalid={invalidId}
            aria-describedby="steam-id-help"
            value={settings.steamIdOverride ?? ''}
            onChange={e => updateField('steamIdOverride', e.target.value)}
            placeholder="17-digit SteamID64"
            className={`w-full px-2 py-1 rounded bg-surface-3 border ${invalidId ? 'border-danger ring-1 ring-danger' : 'border-primary'}`}
          />
        </Field>
        <p id="steam-id-help" className={`text-xs ml-[12.75rem] ${invalidId ? 'text-danger' : 'text-secondary'}`}>
          {invalidId ? 'Enter your 17-digit Steam ID and save to unlock the app.' : 'Used to load your KovaaK’s benchmark progress.'}
        </p>
        <Field label="Autostart with Kovaak's">
          <div className="flex flex-col gap-1">
            <Dropdown
              value={settings.autostartEnabled ? 'on' : 'off'}
              onChange={(v: string) => handleAutostartChange(v === 'on')}
              options={[{ label: 'On', value: 'on' }, { label: 'Off', value: 'off' }]}
              size="md"
            />
          </div>
        </Field>
        <Field label="Session gap (minutes)">
          <input
            type="number"
            min={1}
            step={1}
            value={Number.isNaN(settings.sessionGapMinutes) ? '' : settings.sessionGapMinutes}
            onChange={e => updateField('sessionGapMinutes', e.target.valueAsNumber)}
            aria-describedby="session-gap-description"
            className="w-24 px-2 py-1 rounded bg-surface-3 border border-primary"
          />
        </Field>
        <p id="session-gap-description" className="text-xs text-secondary">
          A session ends after this much inactivity following the last completed run.
        </p>
      </div>
    </section>
  )
}
