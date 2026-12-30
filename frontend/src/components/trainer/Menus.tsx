import { useState } from 'react'
import { Library, Play, Plus, Star } from 'lucide-react'
import { ExportPlaylist } from '../../../wailsjs/go/main/App'
import { useScenarioLaunch } from '../../hooks/useScenarioLaunch'
import { useUIState } from '../../hooks/useUIState'
import type { useThresholdTracker } from '../../hooks/useThresholdTracker'
import { menuPlan } from '../../lib/trainer/menu'
import type { TrackedScenario } from '../../lib/trainer/tracker'
import { Button } from '../shared/Button'
import { Modal } from '../shared/Modal'
import { ConfirmModal } from '../shared/ConfirmModal'

// The saved plan stays separate from the in-progress copy parked while another menu is active.
type WorkingMenu = { items: TrackedScenario[]; selection: string; cutoff: number }
type Menu = { name: string; items: TrackedScenario[]; favorite: boolean; paused?: WorkingMenu }
type Destination = { action: 'New' } | { action: 'Open'; menu: Menu }
type Edit = { action: 'Rename' | 'Duplicate'; menu: Menu }
type Confirmation = { action: 'Delete' | 'Update' | 'Start'; menu: Menu }

export function Menus({ tracker, ratio, onNewMenu }: {
  tracker: ReturnType<typeof useThresholdTracker>
  ratio: number
  onNewMenu: () => void
}) {
  const [menus, setMenus] = useUIState<Menu[]>('trainer:menus', [])
  const [activeMenu, setActiveMenu] = useUIState('trainer:activeMenu', '')
  const ordered = [...menus].sort((a, b) => Number(b.favorite) - Number(a.favorite))
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState('')
  const [edit, setEdit] = useState<Edit | null>(null)
  const [confirm, setConfirm] = useState<Confirmation | null>(null)
  const [pending, setPending] = useState<Destination | null>(null)
  const { launching, play, launchError, dismissError } = useScenarioLaunch()
  const [status, setStatus] = useState('')
  const name = draft.trim()
  const taken = menus.some(m => m.name.toLowerCase() === name.toLowerCase() && !(edit?.action === 'Rename' && edit.menu === m))

  function close() {
    dismissError()
    setPending(null)
    setOpen(false)
    setEdit(null)
    setDraft('')
    setStatus('')
  }

  function change(menu: Menu, patch: Partial<Menu>) {
    setMenus(prev => prev.map(m => m === menu ? { ...m, ...patch } : m))
  }

  const working = { items: tracker.tracked, selection: tracker.selection, cutoff: tracker.clearedAt ?? 0 }

  function pauseCurrent() {
    if (activeMenu) setMenus(prev => prev.map(m => m.name === activeMenu ? { ...m, paused: working } : m))
  }

  function switchTo(destination: Destination) {
    pauseCurrent()
    if (destination.action === 'New') {
      tracker.startMenu([])
      onNewMenu()
    } else {
      const { menu } = destination
      const paused = menu.paused
      if (paused) change(menu, { paused: undefined })
      tracker.startMenu(paused?.items ?? menu.items, menu.name, paused?.selection, paused?.cutoff)
    }
    close()
  }

  function requestSwitch(destination: Destination) {
    if (destination.action === 'Open' && destination.menu.name === activeMenu) return close()
    if (!activeMenu && tracker.tracked.length) {
      setEdit(null)
      setDraft('')
      setPending(destination)
    } else switchTo(destination)
  }

  function saveBeforeSwitch(destination: Destination) {
    if (!name || taken) return
    const saved = { name, items: menuPlan(tracker.tracked, ratio), favorite: false, paused: working }
    setMenus(prev => [...prev, saved])
    switchTo(destination)
  }

  function save() {
    if (!name || taken || (!edit && !tracker.tracked.length)) return
    if (!edit) pauseCurrent()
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
    if (action === 'Update') {
      if (menu.name !== activeMenu) pauseCurrent()
      change(menu, { items: menuPlan(tracker.tracked, ratio), paused: undefined })
      setActiveMenu(menu.name)
      setStatus('Updated ' + menu.name)
    }
    if (action === 'Start') {
      tracker.startMenu(menu.items, menu.name)
      close()
    }
  }

  return <>
    {ordered.length > 0 && (
      <select aria-label="Current menu" value={activeMenu} onChange={event => {
        const menu = ordered.find(m => m.name === event.target.value)
        if (menu) requestSwitch({ action: 'Open', menu })
      }} className="min-w-0 max-w-48 rounded-lg border border-primary bg-surface-2 px-3 py-2 text-sm text-primary">
        {!activeMenu && <option value="" disabled>Untitled menu</option>}
        {ordered.map(menu => <option key={menu.name} value={menu.name}>{menu.name}</option>)}
      </select>
    )}
    <Button onClick={() => requestSwitch({ action: 'New' })}><Plus size={15} />New menu</Button>
    <Button onClick={() => setOpen(true)}><Library size={15} className="mr-1.5" />My menus</Button>
    <Modal isOpen={open && !pending} onClose={close} title="My menus" width={780} height="auto">
      <div className="overflow-auto p-4 space-y-4 text-sm text-primary">
        <form className="flex flex-wrap gap-2" onSubmit={event => { event.preventDefault(); save() }}>
          <input aria-label="Menu name" placeholder="Name your training menu" maxLength={80}
            className="flex-1 min-w-40 bg-surface-3 rounded px-3 py-2" value={draft} onChange={e => setDraft(e.target.value)} />
          <Button variant="accent" disabled={!name || taken || (!edit && !tracker.tracked.length)}>{edit?.action ?? 'Save current menu'}</Button>
          {edit && <Button type="button" onClick={() => { setEdit(null); setDraft('') }}>Cancel</Button>}
        </form>
        {taken && <p role="alert">That menu name is in use.</p>}
        <p className="text-secondary">Select a menu to pick up where you left off. Update saves your current scenarios and goals to that menu.</p>
        {launchError}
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
              <Button disabled={!tracker.tracked.length} onClick={() => setConfirm({ action: 'Update', menu })}>Update</Button>
              <Button variant="accent" disabled={menu.name === activeMenu} onClick={() => requestSwitch({ action: 'Open', menu })}>
                {menu.name === activeMenu ? 'Current' : 'Select'}
              </Button>
            </div>
            <details>
              <summary className="cursor-pointer text-secondary">Scenarios and menu actions</summary>
              <div className="my-2 flex flex-wrap gap-1">
                {menu.items.map(item =>
                  <Button key={item.name} variant="ghost" aria-label={`Play ${item.name} in KovaaK’s`}
                    disabled={launching !== null} onClick={() => play(item.name)}>
                    <Play size={13} className="shrink-0" />
                    <span className="break-words min-w-0">{item.name}</span>
                  </Button>
                )}
              </div>
              <div className="flex flex-wrap gap-1">
                {menu.name === activeMenu && <Button onClick={() => setConfirm({ action: 'Start', menu })}>Start fresh</Button>}
                <Button onClick={() => exportMenu(menu)}>Export to KovaaK’s</Button>
                <Button onClick={() => { setEdit({ action: 'Rename', menu }); setDraft(menu.name) }}>Rename</Button>
                <Button onClick={() => { setEdit({ action: 'Duplicate', menu }); setDraft(menu.name + ' copy') }}>Duplicate</Button>
                <Button onClick={() => { tracker.appendScenarios(menu.items); close() }}>Add missing scenarios to current menu</Button>
                <Button variant="ghost" onClick={() => setConfirm({ action: 'Delete', menu })}>Delete</Button>
              </div>
              <p className="mt-2 text-xs text-secondary">Export replaces the matching playlist, including in-game edits. If KovaaK’s still shows the old list, play a scenario above.</p>
            </details>
          </section>
        )}
      </div>
    </Modal>
    {pending && <Modal isOpen onClose={() => setPending(null)} title="Save current menu?" width={440} height="auto">
      <form className="p-5 space-y-4 text-sm" onSubmit={event => { event.preventDefault(); saveBeforeSwitch(pending) }}>
        <p>Give this menu a name to keep its goals and progress before switching.</p>
        <input data-initial-focus aria-label="Save as" placeholder="Menu name" maxLength={80}
          className="w-full bg-surface-3 rounded-lg border border-primary px-3 py-2"
          value={draft} onChange={event => setDraft(event.target.value)} />
        {taken && <p role="alert">That menu name is in use.</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => setPending(null)}>Cancel</Button>
          <Button type="button" variant="danger" onClick={() => switchTo(pending)}>Discard</Button>
          <Button variant="accent" disabled={!name || taken}>Save and continue</Button>
        </div>
      </form>
    </Modal>}
    {confirm && <ConfirmModal title={confirm.action + ' ' + confirm.menu.name + '?'} confirmLabel={confirm.action}
      message={({ Delete: 'Remove this saved menu and its paused progress? Your active goals stay in place.', Update: 'Replace the saved plan with your current scenarios and goals? This discards any paused progress for this menu and makes it your current menu.', Start: 'Reload the saved plan with current personal bests? This discards active edits and resets. Runs in the selected period will count.' })[confirm.action]}
      onClose={() => setConfirm(null)} onConfirm={() => apply(confirm)} />}
  </>
}
