import { Clock3, ExternalLink, FolderOpen, UserRound } from 'lucide-react'
import { BrowserOpenURL } from '../../../../wailsjs/runtime'
import { validSteamId } from '../../../lib/steamId'
import type { Settings } from '../../../types/ipc'
import { Field } from './Field'

type Props = {
  setup: boolean
  settings: Settings
  updateField: <K extends keyof Settings>(key: K, value: Settings[K]) => void
}

const input = 'w-full min-w-0 rounded-lg border bg-surface px-3 py-2 text-sm transition-colors hover:border-secondary focus:border-accent'

export function SettingsGeneral({ setup, settings, updateField }: Props) {
  const invalidId = !validSteamId(settings.steamIdOverride)
  const showIdError = invalidId && !!settings.steamIdOverride
  return (
    <section aria-label="Training data" className="grid gap-5 rounded-xl border border-primary bg-surface-2 p-5 sm:grid-cols-2">
      {setup && <div className="space-y-2 border-b border-primary pb-4 sm:col-span-2">
        <h2 className="text-lg font-semibold">Set up your training history</h2>
        <p className="text-secondary">
          Paste your 17-digit ID from{' '}
          <button type="button" className="inline-flex items-center gap-1 text-accent-light hover:underline"
            onClick={() => BrowserOpenURL('https://store.steampowered.com/account/')}>
            Steam account details <ExternalLink size={13} />
          </button>. Check your stats folder, then select <strong className="text-primary">Save</strong> to unlock the app.
        </p>
      </div>}
      <div className="space-y-2">
        <Field label="Steam ID" icon={UserRound}>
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
            className={input + (showIdError ? ' border-danger' : ' border-primary')}
          />
        </Field>
        <p id="steam-id-help" className={showIdError ? 'text-xs text-danger' : 'text-xs text-secondary'}>
          {showIdError ? 'Use all 17 digits of your Steam ID.' : 'Used to load your KovaaK’s benchmark progress.'}
        </p>
      </div>
      <div className="space-y-2">
        <Field label="Session gap (minutes)" icon={Clock3}>
          <input
            type="number"
            min={1}
            step={1}
            value={Number.isNaN(settings.sessionGapMinutes) ? '' : settings.sessionGapMinutes}
            onChange={e => updateField('sessionGapMinutes', e.target.valueAsNumber)}
            aria-describedby="session-gap-description"
            className={input + ' border-primary'}
          />
        </Field>
        <p id="session-gap-description" className="text-xs text-secondary">
          A break this long starts a new session on your next run.
        </p>
      </div>
      <div className="min-w-0 space-y-2 sm:col-span-2">
        <Field label="Stats directory" icon={FolderOpen}>
          <input
            value={settings.statsDir}
            onChange={e => updateField('statsDir', e.target.value)}
            aria-describedby="stats-directory-help"
            spellCheck={false}
            className={input + ' border-primary'}
          />
        </Field>
        <p id="stats-directory-help" className="text-xs leading-relaxed text-secondary">
          In your Steam library, right-click KovaaK’s and choose <strong>Manage → Browse local files</strong>.
          Open <strong>FPSAimTrainer\stats</strong> and paste the full path to that folder here. It contains your run CSV files.
        </p>
      </div>
    </section>
  )
}
