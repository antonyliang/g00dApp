import { useMemo } from 'react'
import { sessionProgressWindow } from '../lib/trainer/tracker'
import { useStore } from './useStore'

export function useTrainingWindow(clearedAt: number | null) {
  const activeSession = useStore(s => s.isInSession ? s.sessions[0] : null)
  const progressWindow = useMemo(
    () => sessionProgressWindow(activeSession, clearedAt),
    [activeSession, clearedAt],
  )
  return { progressWindow, activeSession }
}
