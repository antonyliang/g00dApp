import { ScenarioFamilies } from './ScenarioFamilies'
import { RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { Button } from '../../../components/shared/Button'
import { useScenarioModifiers } from '../../../hooks/useScenarioModifiers'
import { DEFAULT_MODIFIERS, discoverModifiers, resolvedFamilyKey } from '../../../lib/analysis/scenarioModifiers'
import { getRatingRuns } from '../../../lib/internal'
import { formatNumber, normalizeScenarioKey, pluralize } from '../../../lib/utils'

type Scan =
  | { phase: 'idle' | 'scanning' | 'saved' | 'regrouped' }
  | { phase: 'families'; names: string[] }
  | { phase: 'failed'; message: string }
  | { phase: 'preview'; names: string[]; candidates: ReturnType<typeof discoverModifiers>; selected: readonly string[]; error?: string }

export function SettingsScenarioModifiers({ unsavedFolder }: { unsavedFolder: boolean }) {
  const { modifiers, extras, updatedAt, save, overrides, saveOverrides } = useScenarioModifiers()
  const [scan, setScan] = useState<Scan>({ phase: 'idle' })
  const scanning = scan.phase === 'scanning'

  const scanNames = async (view: 'families' | 'dictionary') => {
    setScan({ phase: 'scanning' })
    try {
      const runs = await getRatingRuns()
      const distinct = new Map(runs.map(({ name }) => [normalizeScenarioKey(name), name]))
      distinct.delete('')
      const names = Array.from(distinct.values())
      if (!names.length) {
        setScan({ phase: 'failed', message: 'No scenarios found. Check your stats directory and try again.' })
        return
      }
      if (view === 'families') {
        setScan({ phase: 'families', names })
        return
      }
      const candidates = discoverModifiers(names)
      // Keep previously approved terms available even if the current folder lacks examples.
      const missing = extras.filter(term => !candidates.some(candidate => candidate.term === term))
      setScan({
        phase: 'preview', names, selected: extras,
        candidates: [...candidates, ...missing.map(term => ({ term, examples: [] }))],
      })
    } catch (e) {
      setScan({ phase: 'failed', message: 'Couldn’t scan your scenario names. ' + String(e) })
    }
  }

  const apply = () => {
    if (scan.phase !== 'preview' || unsavedFolder) return
    try {
      save([...scan.selected])
      setScan({ phase: 'saved' })
    } catch (e) {
      setScan({ ...scan, error: 'Couldn’t save the dictionary. ' + String(e) })
    }
  }

  const preview = scan.phase === 'preview' ? scan : null
  const proposed = [...DEFAULT_MODIFIERS, ...(preview?.selected ?? [])]
  const families = new Map<string, string[]>()
  for (const name of preview?.names ?? []) {
    const key = resolvedFamilyKey(name, proposed, overrides)
    const variants = families.get(key) ?? []
    variants.push(name)
    families.set(key, variants)
  }
  const familyCount = families.size
  const grouped = [...families].filter(([, names]) => names.length > 1)
    .sort(([a], [b]) => a.localeCompare(b))

  return (
    <section className="space-y-3">
      <h3 className="text-sm font-semibold">Aim Rating</h3>
      <div className="space-y-3 rounded-lg border border-primary bg-surface p-4 text-sm">
        <div className="flex flex-wrap items-center gap-3">
          <span className="w-48">Scenario modifiers</span>
          <span className="flex-1 text-secondary" role="status">
            {scan.phase === 'regrouped' && 'Scenario families saved. '}
            {scan.phase === 'saved' && 'Dictionary saved. '}
            {updatedAt ? 'Last refreshed ' + new Date(updatedAt).toLocaleString() : 'Built-in dictionary'}
          </span>
          {!preview && scan.phase !== 'families' && <div className="flex flex-col gap-2">
            <Button variant="primary" onClick={() => scanNames('dictionary')} disabled={scanning || unsavedFolder}>
              <RefreshCw size={14} className={scanning ? 'animate-spin' : ''} />
              {scanning ? 'Scanning…' : updatedAt ? 'Refresh dictionary' : 'Build dictionary'}
            </Button>
            <Button onClick={() => scanNames('families')} disabled={scanning || unsavedFolder}>Show scenario families</Button>
          </div>}
        </div>
        <p className="text-xs text-secondary">
          Aim Rating ignores modifiers like “Easy” when grouping scenarios into families. Scan local scenario names to find more.
        </p>
        <details className="text-xs text-secondary">
          <summary className="cursor-pointer">Active dictionary ({pluralize(modifiers.length, 'term')})</summary>
          <p className="mt-1">{DEFAULT_MODIFIERS.join(', ')}</p>
          <p>Percentages and sizes like XSmall, XXSmall and XLarge are recognized automatically.</p>
          {extras.length > 0 && <p className="mt-1 text-primary">Your additions include {extras.join(', ')}.</p>}
        </details>
        {unsavedFolder && <p className="text-xs text-secondary">Save the stats directory before updating the dictionary.</p>}
        {scan.phase === 'failed' && <p role="alert" className="text-danger">{scan.message}</p>}
        {scan.phase === 'families' && <ScenarioFamilies names={scan.names} modifiers={modifiers}
          overrides={overrides} disabled={unsavedFolder} onClose={() => setScan({ phase: 'idle' })}
          onSave={next => {
            saveOverrides(next)
            setScan({ phase: 'regrouped' })
          }} />}
        {preview && <div className="space-y-3 border-t border-primary pt-3">
          {preview.candidates.some(({ term }) => !extras.includes(term))
            ? <p>Choose modifiers to ignore across all scenario names.</p>
            : <p>No new modifiers found.</p>}
          {preview.candidates.length > 0 && <div className="max-h-52 overflow-y-auto">
            {preview.candidates.map(({ term, examples }) => (
              <label key={term} className="flex items-center gap-3 py-1 cursor-pointer">
                <input type="checkbox" aria-label={term} checked={preview.selected.includes(term)}
                  onChange={event => setScan({ ...preview, selected: event.target.checked
                    ? [...preview.selected, term] : preview.selected.filter(value => value !== term) })} />
                <span className="min-w-24 font-medium">{term}</span>
                <span className="text-xs text-secondary">{examples.join(' · ') || 'Previously added'}</span>
              </label>
            ))}
          </div>}
          <div aria-live="polite">
            {pluralize(preview.names.length, 'scenario')} · {formatNumber(familyCount)} {familyCount === 1 ? 'family' : 'families'}
          </div>
          {grouped.length > 0 && <details className="text-xs">
            <summary className="cursor-pointer text-secondary">Preview families with multiple variants ({grouped.length})</summary>
            <ul className="mt-2 max-h-52 overflow-y-auto">
              {grouped.map(([key, names]) => <li className="border-t border-primary py-1.5" key={key}>
                <span className="font-medium">{key}</span>
                <span className="block text-secondary">{names.join(' · ')}</span>
              </li>)}
            </ul>
          </details>}
          <p className="text-xs text-secondary">Applying changes recalculates your full Aim Rating history. Your original scores stay unchanged.</p>
          {preview.error && <p role="alert" className="text-danger">{preview.error}</p>}
          <div className="flex gap-2">
            <Button variant="accent" onClick={apply} disabled={unsavedFolder}>Apply dictionary</Button>
            <Button variant="secondary" onClick={() => setScan({ phase: 'idle' })}>Cancel</Button>
          </div>
        </div>}
      </div>
    </section>
  )
}
