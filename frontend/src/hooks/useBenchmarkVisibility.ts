import { useMemo } from 'react'
import {
  autoHiddenRanks,
  resolveVisibleRankIndices,
  scenarioRanksIn,
  type RankVisibilitySettings,
} from '../lib/benchmarks/visibility'
import type { BenchmarkProgress } from '../types/ipc'
import { usePageState } from './usePageState'

/**
 * The user's rank-column preferences, without a benchmark's progress to resolve
 * them against.
 *
 * Given a `benchmarkId` (a difficulty's `kovaaksBenchmarkId`), the preferences
 * are that benchmark's own: each difficulty has its own rank ladder, so hidden
 * column indices only mean something per benchmark. A benchmark not yet
 * customised starts from the page-wide preferences, which is also what you get
 * with no id at all.
 *
 * Split out because which columns are visible also depends on how far the
 * benchmark's scenarios have got. A page rendering several benchmarks reads the
 * preferences once here and hands them to `resolveVisibleRankIndices` per
 * benchmark; a hook cannot be called in a loop.
 */
export function useBenchmarkVisibilitySettings(benchmarkId?: number) {
  // The page-wide preferences, from before they were per benchmark. Seeding from
  // them means nobody loses their columns on upgrade.
  const [pageAutoHide] = usePageState<boolean>('bench:visibility:autoHide', false)
  const [pageCount] = usePageState<number>('bench:visibility:count', 4)
  const [pageManual] = usePageState<number[]>('bench:visibility:manual', [])

  const prefix = visibilityKeyPrefix(benchmarkId)
  const [autoHideCleared, setAutoHideCleared] = usePageState<boolean>(`${prefix}:autoHide`, pageAutoHide)
  const [visibleRankCount, setVisibleRankCount] = usePageState<number>(`${prefix}:count`, pageCount)

  // Store manually hidden indices as array for JSON serialization
  const [manuallyHiddenArr, setManuallyHiddenArr] = usePageState<number[]>(`${prefix}:manual`, pageManual)

  const manuallyHidden = useMemo(() => new Set(manuallyHiddenArr), [manuallyHiddenArr])

  const settings = useMemo<RankVisibilitySettings>(
    () => ({ autoHideCleared, visibleRankCount, manuallyHidden }),
    [autoHideCleared, visibleRankCount, manuallyHidden],
  )

  const toggleManualRank = (idx: number) => {
    setManuallyHiddenArr(prev => {
      const next = new Set(prev)
      if (next.has(idx)) next.delete(idx)
      else next.add(idx)
      return Array.from(next)
    })
  }
  const resetManual = () => setManuallyHiddenArr([])

  return {
    settings,
    autoHideCleared, setAutoHideCleared,
    visibleRankCount, setVisibleRankCount,
    manuallyHidden, toggleManualRank, resetManual,
  }
}

/**
 * Key prefix for a benchmark's rank-column preferences. With no id it is the
 * page-wide prefix, so the hook falls back to the page-wide preferences.
 */
export function visibilityKeyPrefix(benchmarkId?: number): string {
  return benchmarkId == null ? 'bench:visibility' : `bench:visibility:${benchmarkId}`
}

export function useBenchmarkVisibility(progress: BenchmarkProgress | null, benchmarkId?: number) {
  const rankDefs = progress?.ranks || []
  const categories = progress?.categories || []

  const {
    settings,
    autoHideCleared, setAutoHideCleared,
    visibleRankCount, setVisibleRankCount,
    manuallyHidden, toggleManualRank, resetManual,
  } = useBenchmarkVisibilitySettings(benchmarkId)

  const scenarioRanks = useMemo(() => scenarioRanksIn(progress), [progress])

  // Reported separately from the visible set so the rank picker can grey out the
  // columns it hid on the user's behalf rather than looking broken.
  const autoHidden = useMemo(
    () => autoHiddenRanks(rankDefs.length, scenarioRanks, autoHideCleared, visibleRankCount),
    [rankDefs.length, scenarioRanks, autoHideCleared, visibleRankCount],
  )

  const visibleRankIndices = useMemo(
    () => resolveVisibleRankIndices(rankDefs.length, scenarioRanks, settings),
    [rankDefs.length, scenarioRanks, settings],
  )

  return {
    rankDefs,
    categories,
    autoHideCleared, setAutoHideCleared,
    manuallyHidden, toggleManualRank, resetManual,
    visibleRankCount, setVisibleRankCount,
    autoHidden,
    visibleRankIndices,
    visibleRanks: visibleRankIndices.map(i => rankDefs[i])
  }
}
