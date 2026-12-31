import { ChevronDown, SlidersHorizontal } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import type { Settings } from '../../../types/ipc'

type Props = {
  children: ReactNode
  settings: Settings
  updateField: <K extends keyof Settings>(key: K, value: Settings[K]) => void
}

export function SettingsAdvanced({ settings, updateField, children }: Props) {
  const [showAdvanced, setShowAdvanced] = useState(false)
  return (
    <section className="rounded-xl border border-primary bg-surface-2">
      <h2>
        <button
          aria-label={showAdvanced ? 'Hide advanced' : 'Show advanced'}
          aria-expanded={showAdvanced}
          aria-controls="advanced-options"
          onClick={() => setShowAdvanced(v => !v)}
          className="flex w-full items-center gap-3 rounded-xl px-5 py-4 text-left hover:bg-hover"
        >
          <SlidersHorizontal size={18} className="shrink-0 text-accent-light" />
          <span className="flex flex-1 flex-wrap items-baseline gap-x-4 gap-y-1">
            <span className="font-semibold">Advanced</span>
            <span className="text-xs text-secondary">Startup history, benchmark catalog and scenario families</span>
          </span>
          <ChevronDown size={18} className={showAdvanced ? 'rotate-180' : ''} />
        </button>
      </h2>
      <div id="advanced-options" hidden={!showAdvanced} className="space-y-5 px-5 pb-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-primary pt-4">
          <div>
            <label htmlFor="startup-files" className="font-semibold">Stats files to read at startup</label>
            <p id="startup-files-help" className="mt-1 text-xs text-secondary">Set the limit to 0 to read all existing files.</p>
          </div>
          <input id="startup-files" type="number" min={0} step={1} aria-describedby="startup-files-help"
            value={settings.maxExistingOnStart ?? 0}
            onChange={e => updateField('maxExistingOnStart', Math.max(0, Number(e.target.value)))}
            className="w-28 rounded-lg border border-primary bg-surface px-3 py-2"
          />
        </div>
        {children}
      </div>
    </section>
  )
}
