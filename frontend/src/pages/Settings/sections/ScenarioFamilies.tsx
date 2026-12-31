import { useMemo, useState } from 'react'
import { Button } from '../../../components/shared/Button'
import { resolvedFamilyKey, STANDALONE_PREFIX, type FamilyOverrides } from '../../../lib/analysis/scenarioModifiers'
import { normalizeScenarioKey } from '../../../lib/utils'

type Props = {
  names: string[]
  modifiers: readonly string[]
  overrides: FamilyOverrides
  disabled: boolean
  onSave: (overrides: FamilyOverrides) => void
  onClose: () => void
}

export function ScenarioFamilies({ names, modifiers, overrides, disabled, onSave, onClose }: Props) {
  const [draft, setDraft] = useState(overrides)
  const [selected, setSelected] = useState<string[]>([])
  const [search, setSearch] = useState('')
  const [target, setTarget] = useState('')
  const [error, setError] = useState('')
  const destination = normalizeScenarioKey(target)
  const query = search.trim().toLowerCase()
  const { groups, choices } = useMemo(() => {
    const families = new Map<string, string[]>()
    for (const name of [...names].sort((a, b) => a.localeCompare(b))) {
      const key = resolvedFamilyKey(name, modifiers, draft)
      const members = families.get(key) ?? []
      members.push(name)
      families.set(key, members)
    }
    const sorted = [...families].sort(([a], [b]) => a.localeCompare(b))
    const groups = sorted.filter(([, members]) => members.length > 1)
    const singles = sorted.flatMap(([, members]) => members.length === 1 ? members : [])
    if (singles.length) groups.push(['', singles.sort((a, b) => a.localeCompare(b))])
    const choices = sorted.map(([key]) => key).filter(key => !key.startsWith(STANDALONE_PREFIX))
    return { groups, choices }
  }, [names, modifiers, draft])

  const move = (family: string | null | undefined) => {
    const next = { ...draft }
    for (const key of selected) {
      if (family === undefined) delete next[key]
      else next[key] = family
    }
    setDraft(next)
    setSelected([])
    setTarget('')
    setSearch('')
    setError('')
  }

  const save = () => {
    try {
      onSave(draft)
    } catch (e) {
      setError('Couldn’t save scenario families. ' + String(e))
    }
  }

  const input = 'min-w-0 rounded border border-primary bg-surface px-2 py-1.5'
  return <div className="space-y-3 border-t border-primary pt-3">
    <h4 className="font-semibold">Scenario families</h4>
    <p className="text-xs text-secondary">Select scenarios to move them together. Independent scenarios each count as a separate family. Manual assignments take priority over the dictionary.</p>
    <div className="flex flex-wrap items-center gap-2">
      <input type="search" className={input + ' flex-1'} aria-label="Search families and scenarios"
        placeholder="Search families and scenarios" value={search} onChange={event => setSearch(event.target.value)} />
      <span aria-live="polite">{selected.length} selected</span>
      <Button variant="ghost" disabled={!selected.length} onClick={() => setSelected([])}>Clear selection</Button>
    </div>
    <div className="max-h-80 overflow-y-auto rounded border border-primary bg-surface">
      {groups.map(([key, members]) => {
        const label = key || 'Independent'
        const visible = label.toLowerCase().includes(query) ? members : members.filter(name => name.toLowerCase().includes(query))
        if (!visible.length) return null
        return <div key={key} role="group" aria-label={label}>
          <h5 className="sticky top-0 bg-surface-3 px-3 py-1.5 font-semibold">{label} · {members.length}</h5>
          {visible.map(name => {
            const id = normalizeScenarioKey(name)
            return <label key={id} className="flex cursor-pointer items-center gap-2 px-3 py-1.5 hover:bg-hover">
              <input type="checkbox" aria-label={name} checked={selected.includes(id)}
                onChange={event => setSelected(event.target.checked ? [...selected, id] : selected.filter(item => item !== id))} />
              {name}
              {Object.hasOwn(draft, id) && <span className="ml-auto text-xs text-secondary">
                {draft[id] === null ? 'Manually independent' : 'Manual · ' + draft[id]}
              </span>}
            </label>
          })}
        </div>
      })}
      <p className="hidden p-3 text-secondary only:block">No matching scenarios.</p>
    </div>
    <div className="flex flex-wrap items-center gap-2">
      <input className={input + ' flex-1'} list="rating-families" aria-label="Destination family"
        placeholder="Existing or new family" value={target} onChange={event => setTarget(event.target.value)} />
      <datalist id="rating-families">{choices.map(key => <option key={key} value={key} />)}</datalist>
      <Button disabled={!selected.length || !destination} onClick={() => move(destination)}>Move to family</Button>
      <Button disabled={!selected.length} onClick={() => move(null)}>Make independent</Button>
      <Button disabled={!selected.length} onClick={() => move(undefined)}>Restore automatic</Button>
    </div>
    <p className="text-xs text-secondary">Saving recalculates your full Aim Rating history on this device. Your scores stay unchanged.</p>
    {error && <p role="alert" className="text-danger">{error}</p>}
    <div className="flex gap-2">
      <Button variant="accent" disabled={disabled || draft === overrides} onClick={save}>Save families</Button>
      <Button onClick={onClose}>Cancel</Button>
    </div>
  </div>
}
