import { useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { sessionsScenarioPath } from '../lib/routes'

/**
 * Opens a scenario in the Sessions tab, pre-selected.
 *
 * Shared so that clicking a scenario name means the same thing wherever one is
 * rendered — the benchmark tables and the Trainer's goal blocks both land in the
 * same place.
 */
export function useOpenInSessions(): (scenario: string) => void {
  const navigate = useNavigate()
  return useCallback(
    (scenario: string) => navigate(sessionsScenarioPath(scenario)),
    [navigate],
  )
}
