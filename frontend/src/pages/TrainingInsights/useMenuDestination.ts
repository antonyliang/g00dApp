import { useState } from 'react'
import { useThresholdTracker } from '../../hooks/useThresholdTracker'
import { useUIState } from '../../hooks/useUIState'
import { menuAdditions, menuPlan, type Menu } from '../../lib/trainer/menu'
import { normalizeScenarioKey, pluralize } from '../../lib/utils'

export function useMenuDestination() {
  const [menus, setMenus] = useUIState<Menu[]>('trainer:menus', [])
  const [active] = useUIState('trainer:activeMenu', '')
  const [ratio] = useUIState('page:/trainer:bench:progress:threshold', 0.95)
  const { tracked, appendScenarios } = useThresholdTracker()
  const [destination, setDestination] = useState('current')
  const [draft, setDraft] = useState('')
  const [status, setStatus] = useState('')
  const creating = destination === 'new'
  const target = menus.find(menu => 'saved:' + menu.name === destination)
  const existing = creating ? [] : target ? target.paused?.items ?? target.items : tracked
  const present = new Set(existing.map(item => normalizeScenarioKey(item.name)))
  const name = draft.trim()
  const taken = menus.some(menu => menu.name.toLowerCase() === name.toLowerCase())
  const valid = creating ? !!name && !taken : destination === 'current' || !!target
  const label = creating ? name : target?.name ?? (active || 'current menu')

  function add(names: string[]) {
    const additions = menuAdditions(existing, names, ratio)
    if (!valid || !additions.length) return
    if (creating) {
      setMenus([...menus, { name, items: menuPlan(additions, ratio), favorite: false }])
      setDestination('saved:' + name)
      setDraft('')
    } else if (target) {
      // Resume the working copy on next open. Only Trainer's Update changes a saved plan.
      const working = target.paused ?? { items: target.items, selection: '', cutoff: 0 }
      setMenus(menus.map(menu => menu === target
        ? { ...menu, paused: { ...working, items: [...working.items, ...additions] } } : menu))
    } else {
      appendScenarios(additions)
    }
    setStatus('Added ' + pluralize(additions.length, 'scenario') + ' to ' + label + '. ' +
      (destination === 'current' ? '' : 'Select it in Train to begin.'))
  }

  return { menus, active, label, destination, setDestination, draft, setDraft, creating, taken, valid, present, add, status, setStatus }
}
