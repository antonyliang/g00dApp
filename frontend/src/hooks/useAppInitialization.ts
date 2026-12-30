import { useEffect, useRef } from 'react'
import { EventsOn } from '../../wailsjs/runtime'
import { getRecentScenarios, getSettings } from '../lib/internal'
import { validSteamId } from '../lib/steamId'
import { getScenarioName } from '../lib/utils'
import { clearScenarioHistory, invalidateScenarioHistory } from './useScenarioHistory'
import { useStore } from './useStore'

export function useAppInitialization() {
  const generation = useRef(0)
  const mergeScenarios = useStore(s => s.mergeScenarios)
  const addScenario = useStore(s => s.addScenario)
  const updateScenario = useStore(s => s.updateScenario)
  const incNew = useStore(s => s.incNew)
  const resetNew = useStore(s => s.resetNew)
  const setScenarios = useStore(s => s.setScenarios)
  const setSteamIdReady = useStore(s => s.setSteamIdReady)
  const setSessionGap = useStore(s => s.setSessionGap)

  // Startup effect: run once to load initial data
  useEffect(() => {

    let cancelled = false
    const requestedGeneration = generation.current
    getRecentScenarios()
      .then((arr) => { if (!cancelled && requestedGeneration === generation.current) mergeScenarios(arr) })
      .catch((err: unknown) => console.warn('GetRecentScenarios failed:', err))

    // Keep protected routes unmounted until the saved identity is known.
    getSettings()
      .then((s) => {
        if (cancelled) return
        setSteamIdReady(validSteamId(s?.steamIdOverride))
        if (typeof s?.sessionGapMinutes === 'number') setSessionGap(s.sessionGapMinutes)
      })
      .catch(() => { if (!cancelled) setSteamIdReady(false) })
    return () => { cancelled = true }
  }, [mergeScenarios, setSessionGap, setSteamIdReady])

  // Subscriptions effect: keep separate so it can cleanup/re-subscribe if handlers change
  useEffect(() => {
    const off = EventsOn('scenario:added', (data: any) => {
      const rec = data && data.filePath && data.stats ? data : null
      if (rec) {
        invalidateScenarioHistory(getScenarioName(rec))
        addScenario(rec)
        incNew()
      }
    })

    const offUpd = EventsOn('scenario:updated', (data: any) => {
      const rec = data && data.filePath && data.stats ? data : null
      if (rec) {
        invalidateScenarioHistory(getScenarioName(rec))
        updateScenario(rec)
      }
    })

    const offWatcher = EventsOn('watcher:started', (_data: any) => {
      // Clear current scenarios so re-parsed existing files don't duplicate entries
      generation.current++
      clearScenarioHistory()
      setScenarios([])
      resetNew()
    })

    return () => {
      try { off() } catch (e) { /* ignore */ }
      try { offUpd() } catch (e) { /* ignore */ }
      try { offWatcher() } catch (e) { /* ignore */ }
    }
  }, [addScenario, updateScenario, incNew, setScenarios, resetNew])
}
