import { useEffect, useMemo, useState } from 'react'
import { dayWindow } from '../lib/trainer/menu'
import { sessionProgressWindow } from '../lib/trainer/tracker'
import { useStore } from './useStore'
import { useUIState } from './useUIState'

export function useTrainingWindow(clearedAt: number | null) {
  const activeSession = useStore(s => s.isInSession ? s.sessions[0] : null)
  // Keep the original Train preference when viewing the dock from other pages.
  const [period, setPeriod] = useUIState<'today' | 'session'>('page:/trainer:period', 'today')
  const [day, setDay] = useState(() => new Date())
  useEffect(() => {
    const refresh = () => setDay(new Date())
    const timer = window.setTimeout(refresh, Math.max(1, dayWindow(day, null).through + 1 - Date.now()))
    window.addEventListener('focus', refresh)
    return () => { window.clearTimeout(timer); window.removeEventListener('focus', refresh) }
  }, [day])
  const progressWindow = useMemo(() => period === 'today' ? dayWindow(day, clearedAt)
    : sessionProgressWindow(activeSession, clearedAt), [period, day, activeSession, clearedAt])
  return { period, setPeriod, progressWindow, activeSession }
}
