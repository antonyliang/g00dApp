import { useEffect, useState } from 'react'
import { EventsOn } from '../../wailsjs/runtime'
import { getTrainingStats } from '../lib/internal'
import type { TrainingStats } from '../types/ipc'

// The startup scan announces each recent run separately; wait for a pause.
const REFRESH_DELAY_MS = 500

type TrainingStatsState = { stats: TrainingStats | null; error: string | null }

/** Lifetime training stats, refreshed as runs are added or the stats folder changes. */
export function useTrainingStats(): TrainingStatsState {
  const [state, setState] = useState<TrainingStatsState>({ stats: null, error: null })

  useEffect(() => {
    let latest = 0
    let timer: number | undefined
    const refresh = () => {
      const request = ++latest
      getTrainingStats()
        .then(stats => { if (request === latest) setState({ stats, error: null }) })
        .catch((err: unknown) => { if (request === latest) setState({ stats: null, error: String(err) }) })
    }
    const refreshSoon = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(refresh, REFRESH_DELAY_MS)
    }

    refresh()
    const unsubscribe = [EventsOn('scenario:added', refreshSoon), EventsOn('watcher:started', refreshSoon)]
    return () => {
      latest = -1
      window.clearTimeout(timer)
      unsubscribe.forEach(off => off())
    }
  }, [])

  return state
}
