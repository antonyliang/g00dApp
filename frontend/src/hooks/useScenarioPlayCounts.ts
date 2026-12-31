import { useMemo } from 'react'
import { getScenarioPlayCounts } from '../lib/internal'
import { useStatsFolderData } from './useStatsFolderData'

/**
 * Total plays by scenario name, from every filename in the stats folder rather
 * than the bounded in-memory store. Empty until the first read finishes.
 */
export function useScenarioPlayCounts(): Map<string, number> {
  const { data } = useStatsFolderData(getScenarioPlayCounts)
  return useMemo(() => new Map(Object.entries(data ?? {})), [data])
}
