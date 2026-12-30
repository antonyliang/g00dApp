import { useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { sessionsScenarioPath } from '../lib/routes'

/** Open a scenario in the Sessions tab, pre-selected. */
export function useOpenInSessions(): (scenario: string) => void {
  const navigate = useNavigate()
  return useCallback(
    (scenario: string) => navigate(sessionsScenarioPath(scenario)),
    [navigate],
  )
}
