import { useState } from 'react'
import { Library, Star } from 'lucide-react'
import { ExportPlaylist } from '../../../wailsjs/go/main/App'
import { useUIState } from '../../hooks/useUIState'
import type { useThresholdTracker } from '../../hooks/useThresholdTracker'
import { menuPlan } from '../../lib/trainer/menu'
import type { TrackedScenario } from '../../lib/trainer/tracker'
import { Button } from '../shared/Button'
import { Modal } from '../shared/Modal'
import { ConfirmModal } from '../shared/ConfirmModal'

type Menu = { name: string; items: TrackedScenario[]; favorite: boolean }
type Edit = { action: 'Rename' | 'Duplicate'; menu: Menu }
type Confirmation = { action: 'Delete' | 'Replace' | 'Start'; menu: Menu }

export function Menus({ tracker, ratio }: { tracker: ReturnType<typeof useThresholdTracker>; ratio: number }) {
  const [menus, setMenus] = useUIState<Menu[]>('trainer:menus', [])
  const [activeMenu, setActiveMenu] = useUIState('trainer:activeMenu', '')
  const ordered = [...menus].sort((a, b) => Number(b.favorite) - Number(a.favorite))
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState('')
  const [edit, setEdit] = useState<Edit | null>(null)
  const [confirm, setConfirm] = useState<Confirmation | null>(null)
  const [status, setStatus] = useState('')
  const name = draft.trim()
  const taken = menus.some(m => m.name.toLowerCase() === name.toLowerCase() && !(edit?.action === 'Rename' && edit.menu === m))

  function close() {
    setOpen(false)
    setEdit(null)
    setDraft('')
    setStatus('')
  }

  function change(menu: Menu, patch: Partial<Menu>) {
    setMenus(prev => prev.map(m => m === menu ? { ...m, ...patch } : m))
  }

  function save() {
    if (!name || taken || (!edit && !tracker.tracked.length)) return
    if (edit?.action === 'Rename') change(edit.menu, { name })
    else setMenus(prev => [...prev, { name, favorite: false, items: edit?.menu.items ?? menuPlan(tracker.tracked, ratio) }])
    setEdit(null)
    setDraft('')
    if (!edit || (edit.action === 'Rename' && edit.menu.name === activeMenu)) setActiveMenu(name)
    setStatus('Saved ' + name)
  }

  async function exportMenu(menu: Menu) {
    try {
      const path = await ExportPlaylist(menu.name, menu.items.map(item => item.name))
      setStatus('Playlist saved to ' + path)
    } catch (error) {
      setStatus('Export failed. ' + String(error))
    }
  }

  function apply({ action, menu }: Confirmation) {
    setEdit(null)
    setDraft('')
    if (action === 'Delete') {
      setMenus(prev => prev.filter(m => m !== menu))
      if (activeMenu === menu.name) setActiveMenu('')
    }
    if (action === 'Replace') {
      change(menu, { items: menuPlan(tracker.tracked, ratio) })
      setActiveMenu(menu.name)
    }
    if (action === 'Start') {
      tracker.startMenu(menu.items, menu.name)
      close()
    }
  }

  function start(menu: Menu) {
    if (tracker.tracked.length) setConfirm({ action: 'Start', menu })
    else apply({ action: 'Start', menu })
  }

  return <>
    {ordered.length > 0 && (
      <select aria-label="Start saved menu" value="" onChange={event => {
        const menu = ordered.find(m => m.name === event.target.value)
        if (menu) start(menu)
      }} className="min-w-0 max-w-48 rounded-lg border border-primary bg-surface-2 px-3 py-2 text-sm text-primary">
        <option value="" disabled>{activeMenu ? 'Switch menu' : 'Start saved menu'}</option>
        {ordered.map(menu => <option key={menu.name} value={menu.name}>{menu.favorite ? '★ ' : ''}{menu.name}</option>)}
      </select>
    )}
    <Button onClick={() => setOpen(true)}><Library size={15} className="mr-1.5" />My menus</Button>
    <Modal isOpen={open} onClose={close} title="My menus" width={780} height="auto">
      <div className="overflow-auto p-4 space-y-4 text-sm text-primary">
        <form className="flex flex-wrap gap-2" onSubmit={event => { event.preventDefault(); save() }}>
          <input aria-label="Menu name" placeholder="Name your training menu" maxLength={80}
            className="flex-1 min-w-40 bg-surface-3 rounded px-3 py-2" value={draft} onChange={e => setDraft(e.target.value)} />
          <Button variant="accent" disabled={!name || taken || (!edit && !tracker.tracked.length)}>{edit?.action ?? 'Save current menu'}</Button>
          {edit && <Button type="button" onClick={() => { setEdit(null); setDraft('') }}>Cancel</Button>}
        </form>
        {taken && <p role="alert">That menu name is in use.</p>}
        <p className="text-secondary">Start loads a fresh copy using current personal bests. Append keeps your current goals and skips scenarios already in training.</p>
        {status && <p role="status" className="break-all">{status}</p>}
        {!menus.length && <p>Add scenarios in Trainer, then save your first menu here.</p>}
        {ordered.map(menu =>
          <section key={menu.name} className="border-t border-primary pt-3 space-y-2">
            <div className="flex items-center gap-2">
              <button aria-label={'Favorite ' + menu.name} aria-pressed={menu.favorite} onClick={() => change(menu, { favorite: !menu.favorite })}>
                <Star size={16} fill={menu.favorite ? 'currentColor' : 'none'} />
              </button>
              <strong className="truncate flex-1">{menu.name}</strong>
              <span className="text-secondary">{menu.items.length} scenarios · {menu.items.flatMap(i => i.goals).reduce((n, g) => n + g.required, 0)} plays</span>
              <Button onClick={() => { tracker.appendScenarios(menu.items); close() }}>Append</Button>
              <Button variant="accent" onClick={() => start(menu)}>Start</Button>
            </div>
            <details>
              <summary className="cursor-pointer text-secondary">Scenarios and menu actions</summary>
              <p className="my-2 break-words">{menu.items.map(i => i.name).join(' · ')}</p>
              <div className="flex flex-wrap gap-1">
                <Button onClick={() => exportMenu(menu)}>Export to KovaaK’s</Button>
                <Button onClick={() => { setEdit({ action: 'Rename', menu }); setDraft(menu.name) }}>Rename</Button>
                <Button onClick={() => { setEdit({ action: 'Duplicate', menu }); setDraft(menu.name + ' copy') }}>Duplicate</Button>
                <Button disabled={!tracker.tracked.length} onClick={() => setConfirm({ action: 'Replace', menu })}>Replace with current</Button>
                <Button variant="ghost" onClick={() => setConfirm({ action: 'Delete', menu })}>Delete</Button>
              </div>
            </details>
          </section>
        )}
      </div>
    </Modal>
    {confirm && <ConfirmModal title={confirm.action + ' ' + confirm.menu.name + '?'} confirmLabel={confirm.action}
      message={({ Delete: 'Remove this saved menu? Your active goals stay in place.', Replace: 'Overwrite the saved menu with your current goals?', Start: 'Replace your active goals and discard unsaved changes? Runs in the selected period will count.' })[confirm.action]}
      onClose={() => setConfirm(null)} onConfirm={() => apply(confirm)} />}
  </>
}
