import { useMemo } from 'react'
import {
  benchmarkColumnsTemplate,
  benchmarkExcludeLeftWidth,
  type BenchmarkColumnArgs,
} from '../lib/benchmarks/columns'

/**
 * Memoized grid geometry for a benchmark table.
 *
 * The geometry itself lives in `lib/benchmarks/columns` so a standalone
 * single-row renderer — which has no hook to call this from — derives its tracks
 * from the same spec the full table does.
 */
export function useBenchmarkColumns({
  scenarioWidth,
  visibleRankCount,
  hasEnergy,
  showNotesCol,
  showTargetCol,
  showHistoryCol,
  rankTrack,
}: BenchmarkColumnArgs) {
  // Memoized on the fields rather than the argument object, so a caller passing a
  // fresh object literal every render still gets a stable result.
  return useMemo(() => {
    const spec: BenchmarkColumnArgs = {
      scenarioWidth,
      visibleRankCount,
      hasEnergy,
      showNotesCol,
      showTargetCol,
      showHistoryCol,
      rankTrack,
    }
    return {
      dynamicColumns: benchmarkColumnsTemplate(spec),
      excludeLeftWidth: benchmarkExcludeLeftWidth(spec),
    }
  }, [
    scenarioWidth, visibleRankCount, hasEnergy, showNotesCol,
    showTargetCol, showHistoryCol, rankTrack,
  ])
}
