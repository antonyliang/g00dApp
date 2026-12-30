import { useEffect, useState } from 'react'
import { EventsOn } from '../../wailsjs/runtime'

// The startup scan announces each recent run separately. Wait for a pause.
const REFRESH_DELAY_MS = 500

type FolderData<T> = { data: T | null; error: string | null }

/** Debounce full-history reads and discard responses from a previous folder. */
export function useStatsFolderData<T>(load: () => Promise<T>): FolderData<T> {
  const [state, setState] = useState<FolderData<T>>({ data: null, error: null })

  useEffect(() => {
    let latest = 0
    let timer: number | undefined
    const refresh = () => {
      const request = ++latest
      load()
        .then(data => { if (request === latest) setState({ data, error: null }) })
        .catch((err: unknown) => { if (request === latest) setState({ data: null, error: String(err) }) })
    }
    const refreshSoon = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(refresh, REFRESH_DELAY_MS)
    }
    const changeFolder = () => {
      ++latest
      setState({ data: null, error: null })
      refreshSoon()
    }

    refresh()
    const unsubscribe = [EventsOn('scenario:added', refreshSoon), EventsOn('watcher:started', changeFolder)]
    return () => {
      ++latest
      window.clearTimeout(timer)
      unsubscribe.forEach(off => off())
    }
  }, [load])

  return state
}
