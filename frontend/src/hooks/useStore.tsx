import type { ReactNode } from 'react'
import { createContext, useCallback, useContext, useMemo, useReducer } from 'react'
import type { Session } from '../types/domain'
import type { ScenarioRecord } from '../types/ipc'
import { sessionReducer, initialSessionState, type SessionState } from '../lib/sessionStore'
import { groupSessions, isSessionActive } from '../lib/sessions'
import { useEffect, useState } from 'react'

type Ctx = SessionState & {
  sessions: Session[]
  mergeScenarios: (items: ScenarioRecord[]) => void
  setScenarios: (items: ScenarioRecord[]) => void
  addScenario: (item: ScenarioRecord) => void
  updateScenario: (item: ScenarioRecord) => void
  incNew: () => void
  resetNew: () => void
  setSessionGap: (minutes: number) => void
  steamIdReady: boolean | null
  setSteamIdReady: (ready: boolean) => void
  isInSession: boolean
}

const StoreCtx = createContext<Ctx | null>(null)

export function StoreProvider({ children }: { children: ReactNode }) {
  const [steamIdReady, setSteamIdReady] = useState<boolean | null>(null)
  const [state, dispatch] = useReducer(sessionReducer, initialSessionState)

  const sessions = useMemo(() => groupSessions(state.scenarios, state.sessionGapMinutes), [state.scenarios, state.sessionGapMinutes])
  const [now, setNow] = useState(() => Date.now())
  const end = sessions[0]?.end
  useEffect(() => {
    let timer: ReturnType<typeof window.setTimeout> | undefined
    const endMs = Date.parse(end ?? '')
    const deadline = endMs + state.sessionGapMinutes * 60_000
    const update = () => {
      const nowMs = Date.now()
      setNow(nowMs)
      window.clearTimeout(timer)
      // A wall-clock change or the browser's maximum timer delay can leave the
      // real deadline ahead of this wake-up. Rearm until that deadline arrives.
      const nextTransition = nowMs < endMs ? endMs : deadline
      if (Number.isFinite(nextTransition) && nextTransition > nowMs) {
        timer = window.setTimeout(update, Math.min(nextTransition - nowMs, 2_147_483_647))
      }
    }
    update()
    window.addEventListener('focus', update)
    return () => { window.clearTimeout(timer); window.removeEventListener('focus', update) }
  }, [end, state.sessionGapMinutes])

  // Stable callbacks so consumers can safely depend on their identity
  const setScenarios = useCallback((items: ScenarioRecord[]) => dispatch({ type: 'set', items }), [dispatch])
  const mergeScenarios = useCallback((items: ScenarioRecord[]) => dispatch({ type: 'merge', items }), [])
  const addScenario = useCallback((item: ScenarioRecord) => dispatch({ type: 'add', item }), [dispatch])
  const updateScenario = useCallback((item: ScenarioRecord) => dispatch({ type: 'update', item }), [dispatch])
  const incNew = useCallback(() => dispatch({ type: 'incNew' }), [dispatch])
  const resetNew = useCallback(() => dispatch({ type: 'resetNew' }), [dispatch])
  const setSessionGap = useCallback((minutes: number) => dispatch({ type: 'setGap', minutes }), [dispatch])

  const isInSession = isSessionActive(sessions[0], state.sessionGapMinutes, now)

  const value = useMemo<Ctx>(() => ({
    ...state,
    sessions,
    mergeScenarios,
    setScenarios,
    addScenario,
    updateScenario,
    incNew,
    resetNew,
    setSessionGap,
    steamIdReady,
    setSteamIdReady,
    isInSession,
  }), [state, sessions, mergeScenarios, setScenarios, addScenario, updateScenario, incNew, resetNew, setSessionGap, steamIdReady, isInSession])
  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>
}

export function useStore<T>(selector: (s: Ctx) => T): T {
  const ctx = useContext(StoreCtx)
  if (!ctx) throw new Error('StoreProvider missing')
  return selector(ctx)
}
