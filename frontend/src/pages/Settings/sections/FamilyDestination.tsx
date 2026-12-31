import { useState } from 'react'
import { Button } from '../../../components/shared/Button'
import { Modal } from '../../../components/shared/Modal'
import { normalizeScenarioKey, pluralize } from '../../../lib/utils'

export type FamilyMove = { source: string | null; names: string[] }
type Props = {
  move: FamilyMove
  families: [string, string[]][]
  onApply: (names: string[], target: string) => void
  onClose: () => void
}

export function FamilyDestination({ move, families, onApply, onClose }: Props) {
  const [search, setSearch] = useState('')
  const [target, setTarget] = useState('')
  const [creating, setCreating] = useState(false)
  const merging = move.source !== null
  const selected = new Set(move.names)
  const query = search.trim().toLowerCase()
  const destination = creating ? normalizeScenarioKey(search) : target
  const existing = families.find(([key]) => key === destination)?.[1] ?? []
  const conflict = creating && (existing.length > 0 || destination === 'independent')
  const moving = move.names.filter(name => !existing.includes(name))
  const options = families.filter(([key, names]) =>
    key !== move.source && (key.includes(query) || names.some(name => name.toLowerCase().includes(query))))
  const valid = destination && !conflict && moving.length > 0
  return <Modal isOpen title={merging ? 'Merge family' : 'Move scenarios'} onClose={onClose} width={560} height="auto">
    <div className="space-y-3 overflow-y-auto p-4 text-sm">
      <div>
        <p className="font-semibold">{merging ? 'Move all ' + pluralize(move.names.length, 'scenario') + ' from ' + move.source
          : pluralize(move.names.length, 'scenario') + ' selected'}</p>
        <p className="mt-1 max-h-20 overflow-auto break-words text-xs text-secondary">{move.names.join(' · ')}</p>
      </div>
      <div className="flex items-center justify-between gap-2">
        <label className="font-medium" htmlFor="family-destination">{creating ? 'New family name' : 'Choose a destination'}</label>
        {!merging && <Button variant="ghost" onClick={() => { setCreating(!creating); setSearch(''); setTarget('') }}>
          {creating ? 'Use existing family' : '+ New family'}
        </Button>}
      </div>
      <input id="family-destination" data-initial-focus type={creating ? 'text' : 'search'}
        placeholder={creating ? 'Enter a family name' : 'Search by family or member scenario'}
        className="w-full rounded-lg border border-primary bg-surface px-3 py-2" value={search}
        onChange={event => { setSearch(event.target.value); setTarget('') }} />
      {!creating && <div className="max-h-60 overflow-y-auto rounded-lg border border-primary bg-surface">
        {options.map(([key, names]) => {
          const alreadyHere = names.filter(name => selected.has(name)).length
          const disabled = alreadyHere === move.names.length
          return <label key={key} className={'flex items-center gap-3 border-b border-primary px-3 py-2 last:border-0 ' +
            (disabled ? 'opacity-50' : 'cursor-pointer hover:bg-hover') + (target === key ? ' bg-surface-3' : '')}>
            <input type="radio" name="destination" aria-label={key} checked={target === key} disabled={disabled}
              onChange={() => setTarget(key)} />
            <span className="min-w-0 flex-1">
              <strong className="block truncate">{key}</strong>
              <span className="block truncate text-xs text-secondary">{names.join(' · ')}</span>
            </span>
            <span className="text-xs text-secondary">{disabled ? 'Already here' : pluralize(names.length, 'scenario')}</span>
          </label>
        })}
        {!options.length && <p className="p-3 text-secondary">No matching families.</p>}
      </div>}
      {conflict && <p role="alert" className="text-danger">Choose a different name or use an existing family.</p>}
      <p aria-live="polite" className="text-secondary">
        {valid ? <><strong className="text-primary">{destination}</strong> will have {pluralize(existing.length + moving.length, 'scenario')}. </> : null}
        Review your changes before choosing Save families.
      </p>
      <div className="flex justify-end gap-2">
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="accent" disabled={!valid} onClick={() => onApply(moving, destination)}>
          {merging ? 'Merge families' : creating ? 'Create and move' : 'Move ' + pluralize(moving.length, 'scenario')}
        </Button>
      </div>
    </div>
  </Modal>
}
