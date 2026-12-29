import { useMemo } from 'react'
import { findScenarioInProgress } from '../lib/benchmarks/progress'
import type { RankDef } from '../types/ipc'
import { useOpenedBenchmarkProgress } from './useOpenedBenchmarkProgress'
import { usePageState } from './usePageState'
import { useUIState } from './useUIState'

export type ScenarioRankOverlay = {
  showRanks: boolean
  setShowRanks: (v: boolean) => void
  /** Rank zones for the scenario, or null when the overlay is off/unavailable. */
  scoreRanks: { ranks: RankDef[]; thresholds: number[] } | null
  /** Display name of the open benchmark, or null when none is open. */
  benchName: string | null
  /** True when the overlay is enabled but the scenario isn't in the open benchmark. */
  ranksUnavailable: boolean
}

/**
 * Shared benchmark-rank overlay wiring for the scenario charts: a persisted
 * show/hide toggle plus the rank thresholds for `scenarioName`, resolved from
 * the benchmark currently open on the Benchmarks tab. Progress is only fetched
 * while the overlay is enabled.
 */
export function useScenarioRankOverlay(scenarioName: string, showRanksKey: string): ScenarioRankOverlay {
  const [showRanks, setShowRanks] = usePageState<boolean>(showRanksKey, false)
  const [openBenchId] = useUIState<string | null>('global:openBenchmark', null)
  const { bench, progress } = useOpenedBenchmarkProgress({ id: showRanks ? openBenchId : null })

  const scoreRanks = useMemo(() => {
    if (!showRanks) return null
    const s = findScenarioInProgress(progress, scenarioName)
    if (s?.thresholds?.length) return { ranks: progress?.ranks || [], thresholds: s.thresholds }
    return null
  }, [showRanks, progress, scenarioName])

  const benchName = bench ? `${bench.abbreviation} ${bench.benchmarkName}` : null
  const ranksUnavailable = showRanks && !scoreRanks
  return { showRanks, setShowRanks, scoreRanks, benchName, ranksUnavailable }
}
