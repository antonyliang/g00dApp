import { useMemo } from 'react'
import { autoHiddenRanks, scenarioRanksIn, visibleRanks } from '../lib/benchmarks/visibility'
import { toggled } from '../lib/utils'
import type { BenchmarkProgress } from '../types/ipc'
import { useUIState } from './useUIState'

const noRanks: number[] = []

/**
 * A benchmark's rank columns, and the user's preferences for them. Each
 * difficulty has its own rank ladder, so preferences are stored per
 * `benchmarkId` (its `kovaaksBenchmarkId`). Train and Benchmarks share them.
 */
export function useBenchmarkVisibility(progress: BenchmarkProgress | null, benchmarkId?: number) {
  const prefix = `page:/benchmarks:bench:visibility:${benchmarkId}`
  const [autoHideCleared, setAutoHideCleared] = useUIState<boolean>(`${prefix}:autoHide`, false)
  const [visibleRankCount, setVisibleRankCount] = useUIState<number>(`${prefix}:count`, 4)
  const [manual, setManual] = useUIState<number[]>(`${prefix}:manual`, noRanks)

  const rankDefs = progress?.ranks ?? []
  const manuallyHidden = useMemo(() => new Set(manual), [manual])
  // Reported separately from the visible set so the rank picker can grey out the
  // columns it hid on the user's behalf rather than looking broken.
  const autoHidden = useMemo(
    () => autoHiddenRanks(rankDefs.length, scenarioRanksIn(progress), autoHideCleared, visibleRankCount),
    [rankDefs.length, progress, autoHideCleared, visibleRankCount],
  )
  const visibleRankIndices = useMemo(
    () => visibleRanks(rankDefs.length, autoHidden, manuallyHidden),
    [rankDefs.length, autoHidden, manuallyHidden],
  )

  return {
    rankDefs,
    autoHideCleared, setAutoHideCleared,
    visibleRankCount, setVisibleRankCount,
    manuallyHidden,
    toggleManualRank: (idx: number) => setManual(prev => toggled(prev, idx)),
    resetManual: () => setManual([]),
    autoHidden,
    visibleRankIndices,
    visibleRanks: visibleRankIndices.map(i => rankDefs[i]),
  }
}
