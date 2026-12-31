import { useMemo, useState } from 'react'
import { Button } from '../../../components/shared/Button'
import { resolvedFamilyKey, STANDALONE_PREFIX, type FamilyOverrides } from '../../../lib/analysis/scenarioModifiers'
import { normalizeScenarioKey, pluralize } from '../../../lib/utils'
import { FamilyDestination, type FamilyMove } from './FamilyDestination'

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
  const [move, setMove] = useState<FamilyMove | null>(null)
  const [lastEdit, setLastEdit] = useState<{ previous: FamilyOverrides; message: string } | null>(null)
  const [error, setError] = useState('')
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
    const choices = sorted.filter(([key]) => !key.startsWith(STANDALONE_PREFIX))
      .sort(([, a], [, b]) => Number(a.length === 1) - Number(b.length === 1))
    return { groups, choices }
  }, [names, modifiers, draft])

  const apply = (members: string[], family: string | null | undefined) => {
    const next = { ...draft }
    for (const name of members) {
      const key = normalizeScenarioKey(name)
      if (family === undefined) delete next[key]
      else next[key] = family
    }
    const action = family === undefined ? 'Restored automatic grouping for ' : family === null ? 'Separated ' : 'Moved '
    setLastEdit({ previous: draft, message: action + pluralize(members.length, 'scenario') + (family ? ' into ' + family : '') + '.' })
    setMove(null)
    setDraft(next)
    setSelected([])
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
    <p className="text-xs text-secondary">Select scenarios to move them, or choose Merge family to move every member together. Independent scenarios count separately.</p>
    <div className="flex flex-wrap items-center gap-2">
      <input type="search" className={input + ' flex-1'} aria-label="Search families and scenarios"
        placeholder="Search families and scenarios" value={search} onChange={event => setSearch(event.target.value)} />
      <Button variant="accent" disabled={!selected.length} onClick={() => setMove({ source: null, names: selected })}>
        Move to family{selected.length > 0 && ' (' + selected.length + ')'}
      </Button>
    </div>
    {selected.length > 0 && <div className="flex flex-wrap items-center gap-2">
      <span className="mr-auto text-xs text-secondary" aria-live="polite">{selected.length} selected</span>
      <Button onClick={() => apply(selected, null)}>Make independent</Button>
      <Button onClick={() => apply(selected, undefined)}>Restore automatic</Button>
      <Button variant="ghost" onClick={() => setSelected([])}>Clear selection</Button>
    </div>}
    <div className="max-h-80 overflow-y-auto rounded border border-primary bg-surface">
      {groups.map(([key, members]) => {
        const label = key || 'Independent'
        const visible = label.toLowerCase().includes(query) ? members : members.filter(name => name.toLowerCase().includes(query))
        if (!visible.length) return null
        return <div key={key} role="group" aria-label={label}>
          <div className="sticky top-0 flex items-center justify-between gap-2 bg-surface-3 px-3 py-1.5">
            <h5 className="font-semibold">{label} · {members.length}</h5>
            {key && choices.length > 1 && <button type="button" className="shrink-0 text-xs font-semibold text-accent-light hover:underline"
              onClick={() => setMove({ source: key, names: members })}>Merge family</button>}
          </div>
          {visible.map(name => {
            const id = normalizeScenarioKey(name)
            return <label key={id} className="flex cursor-pointer items-center gap-2 px-3 py-1.5 hover:bg-hover">
              <input type="checkbox" aria-label={name} checked={selected.includes(name)}
                onChange={event => setSelected(event.target.checked ? [...selected, name] : selected.filter(item => item !== name))} />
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
    {move && <FamilyDestination move={move} families={choices} onApply={apply} onClose={() => setMove(null)} />}
    {lastEdit && <div className="flex items-center justify-between gap-2 rounded-lg bg-surface-3 px-3 py-2">
      <span aria-live="polite">{lastEdit.message} Unsaved changes.</span>
      <Button variant="ghost" onClick={() => {
        setDraft(lastEdit.previous)
        setLastEdit(null)
        setError('')
      }}>Undo</Button>
    </div>}
    <p className="text-xs text-secondary">Saving recalculates your full Aim Rating history on this device. Your scores stay unchanged.</p>
    {error && <p role="alert" className="text-danger">{error}</p>}
    <div className="flex gap-2">
      <Button variant="accent" disabled={disabled || draft === overrides} onClick={save}>Save families</Button>
      <Button onClick={onClose}>Cancel</Button>
    </div>
  </div>
}
