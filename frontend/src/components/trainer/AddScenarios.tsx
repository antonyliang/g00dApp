import { detectScoring, toRun } from '../../lib/trainer/scoring'
import type { ScenarioRun } from '../../lib/trainer/tracker'
import type { TargetMode } from '../../lib/benchmarks/target'
import { Plus, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useStore } from '../../hooks/useStore'
import { useUIState } from '../../hooks/useUIState'
import {
  availableScenarios, buildMenuEntries, parseRequirements, scenarioSources, type SensitivityRow,
} from '../../lib/trainer/menuBuilder'
import { DEFAULT_REQUIRED_PLAYS, DEFAULT_TARGET_RATIO, type TrackedScenario } from '../../lib/trainer/tracker'
import { getScenarioName, normalizeScenarioKey } from '../../lib/utils'
import type { Benchmark, BenchmarkProgress } from '../../types/ipc'
import { Button } from '../shared/Button'
import { Modal } from '../shared/Modal'
import { VirtualizedList } from '../shared/VirtualizedList'

type Props = {
  defaultRatio?: number
  overrides?: ReadonlyMap<string, TargetMode> | null
  tracked: TrackedScenario[]
  benchmarks: Benchmark[]
  progresses: Record<number, BenchmarkProgress>
  onAdd: (scenarios: TrackedScenario[]) => void
}
type Preset = { name: string; rows: SensitivityRow[] }
const blankRow: SensitivityRow = { plays: String(DEFAULT_REQUIRED_PLAYS), sensitivity: '' }
const field = 'min-w-0 rounded border border-primary bg-surface-3 text-primary px-2 py-1.5 text-sm'

export function AddScenarios({ open, setOpen, ...props }: Props & {
  open: boolean
  setOpen: (open: boolean) => void
}) {
  return (
    <>
      <Button variant="accent" onClick={() => setOpen(true)}><Plus size={16} className="mr-1" />Add scenarios</Button>
      <Modal isOpen={open} onClose={() => setOpen(false)} title="Add scenarios" width={880} height={560}>
        <Builder {...props} onAdd={entries => { props.onAdd(entries); setOpen(false) }} />
      </Modal>
    </>
  )
}

function Builder({ defaultRatio = DEFAULT_TARGET_RATIO, overrides, tracked, benchmarks, progresses, onAdd }: Props) {
  const recent = useStore(state => state.scenarios)
  const [query, setQuery] = useState('')
  const [source, setSource] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const [percent, setPercent] = useState(String(Math.round(defaultRatio * 100)))
  const [rows, setRows] = useState<SensitivityRow[]>([blankRow])
  const [presets, setPresets] = useUIState<Preset[]>('trainer:sensitivityPresets', [])
  const [presetName, setPresetName] = useState('')

  const sources = useMemo(() => scenarioSources(recent, benchmarks, progresses), [recent, benchmarks, progresses])
  const available = useMemo(() => availableScenarios(sources.flatMap(s => s.names), tracked), [sources, tracked])
  const [filter, setFilter] = useState('all')
  const scoring = useMemo(() => {
    const samples = new Map<string, ScenarioRun[]>()
    for (const record of recent) {
      const key = normalizeScenarioKey(getScenarioName(record))
      const run = toRun(record)
      if (!run) continue
      const runs = samples.get(key) ?? []
      runs.push(run)
      samples.set(key, runs)
    }
    const modes = new Map(Array.from(samples, ([key, runs]) => [key, detectScoring(runs)]))
    overrides?.forEach((mode, name) => modes.set(normalizeScenarioKey(name), mode))
    return modes
  }, [recent, overrides])
  const chosen = useMemo(() => new Set(selected), [selected])
  const matches = useMemo(() => {
    const group = sources.find(s => s.id === source)
    const keys = group ? new Set(group.names.map(normalizeScenarioKey)) : available.keys()
    const search = normalizeScenarioKey(query)
    // Clearing search restores checked rows for individual deselection.
    return Array.from(keys).filter(key => available.has(key) &&
      (!search || (!chosen.has(key) && key.includes(search))) &&
      (filter === 'all' || (filter === 'hide' ? scoring.get(key) !== 'decay' : scoring.get(key) === filter)))
  }, [available, sources, source, query, filter, scoring, chosen])
  const names = selected.flatMap(key => available.get(key) ?? [])
  const requirements = parseRequirements(rows)
  const validPercent = Number(percent) > 0 && Number(percent) <= 100
  const total = names.length * (requirements?.reduce((sum, row) => sum + row.required, 0) ?? 0)
  const name = presetName.trim()
  const existing = presets.find(p => p.name.toLowerCase() === name.toLowerCase())
  const update = (index: number, patch: Partial<SensitivityRow>) =>
    setRows(current => current.map((row, i) => i === index ? { ...row, ...patch } : row))

  return (
    <>
      <div className="flex-1 min-h-0 overflow-auto grid md:grid-cols-2 gap-5 p-4 text-sm">
        <section className="min-h-64 flex flex-col gap-2">
          <select aria-label="Scenario source" className={field} value={source} onChange={e => setSource(e.target.value)}>
            <option value="">All scenarios</option>
            {sources.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
          <select aria-label="Scoring type" className={field} value={filter} onChange={e => setFilter(e.target.value)}>
            <option value="all">All scoring types</option>
            <option value="hide">Hide known gauntlets</option>
            <option value="raw">Raw only</option>
            <option value="decay">Gauntlets only</option>
          </select>
          <input type="search" data-initial-focus aria-label="Search scenarios" placeholder="Search scenarios · Enter selects first" value={query}
            onKeyDown={event => {
              if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
              event.preventDefault()
              if (event.repeat) return
              const first = matches.find(key => !chosen.has(key))
              if (!first) return
              setSelected([...selected, first])
              setQuery('')
            }}
            onChange={e => setQuery(e.target.value)} className={field} />
          <div className="flex items-center justify-between">
            <Button variant="ghost" disabled={!matches.length} onClick={() => setSelected([...new Set([...selected, ...matches])])}>
              Select all ({matches.length})
            </Button>
            <Button variant="ghost" disabled={!selected.length} onClick={() => setSelected([])}>Clear selection</Button>
          </div>
          <div className="flex-1 min-h-32">
            {matches.length ? (
              <VirtualizedList key={query} items={matches} rowHeight={40} getKey={key => key} renderItem={key => (
                <label className="flex items-center gap-2 rounded px-2 py-1 cursor-pointer hover:bg-surface-3">
                  <input aria-label={available.get(key)} type="checkbox" checked={chosen.has(key)} onChange={e =>
                    setSelected(e.target.checked ? [...selected, key] : selected.filter(k => k !== key))} />
                  <span className="truncate" title={available.get(key)}>{available.get(key)}</span>
                  <span className="ml-auto text-xs text-secondary" title="Based on recent runs and saved overrides">
                    {scoring.get(key) === 'decay' ? '⚡ Gauntlet' : scoring.get(key) === 'raw' ? 'Raw' : '?'}
                  </span>
                </label>
              )} />
            ) : <p className="p-2 text-secondary">No more matching scenarios. Clear the search to review your selection.</p>}
          </div>
        </section>

        <section className="space-y-3 md:overflow-auto pr-1">
          <label className="flex items-center justify-between gap-2">
            Score target (% of PB)
            <input type="number" min="0" max="100" step="any" value={percent} onChange={e => setPercent(e.target.value)}
              className={`${field} w-20`} />
          </label>
          <p className="text-xs text-secondary">Each scenario uses its own raw or decay formula.</p>
          {!validPercent && <p role="alert">Enter a percentage above 0 and up to 100.</p>}
          <h3 className="font-medium pt-2">Sensitivity goals per scenario</h3>
          {presets.length > 0 && (
            <select aria-label="Load sensitivity preset" value="" className={`${field} w-full`} onChange={e => {
              const preset = presets.find(p => p.name === e.target.value)
              if (preset) { setRows(preset.rows); setPresetName(preset.name) }
            }}>
              <option value="" disabled>Load a preset…</option>
              {presets.map(p => <option key={p.name}>{p.name}</option>)}
            </select>
          )}
          {rows.map((row, i) => (
            <div key={i} className="flex gap-2 items-center">
              <input type="number" min={1} max={999} aria-label={`Plays ${i + 1}`} value={row.plays}
                onChange={e => update(i, { plays: e.target.value })} className={`${field} w-16`} />
              <span>plays at</span>
              <input inputMode="decimal" aria-label={`Sensitivity ${i + 1}`} placeholder="Any" value={row.sensitivity}
                onChange={e => update(i, { sensitivity: e.target.value })} className={`${field} w-20`} />
              <span>cm/360</span>
              <Button variant="ghost" disabled={rows.length === 1} aria-label={`Remove goal ${i + 1}`}
                onClick={() => setRows(rows.filter((_, index) => index !== i))}><X size={14} /></Button>
            </div>
          ))}
          <Button onClick={() => setRows([...rows, blankRow])}>+ Add sensitivity</Button>
          <p className="text-xs text-secondary">Leave sensitivity blank for Any. Extra plays at a specific sensitivity count toward Any.</p>
          {!requirements && <p role="alert">Use 1–999 whole plays and a positive sensitivity or Any.</p>}
          <div className="flex gap-2 border-t border-primary pt-3">
            <input aria-label="Preset name" placeholder="Preset name" className={`${field} flex-1`} value={presetName}
              onChange={e => setPresetName(e.target.value)} />
            <Button disabled={!name || !requirements} onClick={() =>
              setPresets([...presets.filter(p => p !== existing), { name, rows }])}>
              {existing ? 'Update preset' : 'Save preset'}
            </Button>
            {existing && <Button variant="ghost" onClick={() => {
              setPresets(presets.filter(p => p !== existing))
              setPresetName('')
            }}>Delete preset</Button>}
          </div>
        </section>
      </div>
      <div className="flex justify-between items-center gap-3 px-4 py-3 border-t border-primary text-sm">
        <span aria-live="polite">{names.length} selected · {total} qualifying plays</span>
        <Button variant="accent" disabled={!names.length || !requirements || !validPercent}
          onClick={() => requirements && onAdd(buildMenuEntries(names, requirements, Number(percent)))}>
          Add to menu
        </Button>
      </div>
    </>
  )
}
