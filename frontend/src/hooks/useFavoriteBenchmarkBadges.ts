import { useEffect, useMemo, useState } from 'react'
import type { RatingRun } from '../lib/analysis/aimRating'
import { benchmarkBadges } from '../lib/benchmarks/badges'
import { benchmarkWeaknesses } from '../lib/benchmarks/weaknesses'
import { getAllBenchmarkProgresses } from '../lib/internal'
import type { BenchmarkProgress } from '../types/ipc'
import { useBenchmarkData } from './useBenchmarkData'

export function useFavoriteBenchmarkBadges(runs: readonly RatingRun[] | null) {
  return useFavoriteBenchmarkInsights(runs).badges
}

export function useFavoriteBenchmarkInsights(runs: readonly RatingRun[] | null) {
  const { favorites, byId } = useBenchmarkData()
  const starred = useMemo(() => favorites.map(id => byId[id]).filter(Boolean), [favorites, byId])
  const [progresses, setProgresses] = useState<Record<number, BenchmarkProgress>>({})

  // The rating history already refreshes after a batch of new plays or a folder change.
  useEffect(() => {
    if (!runs?.length || !starred.length) return
    let cancelled = false
    getAllBenchmarkProgresses()
      .then(({ progresses }) => { if (!cancelled) setProgresses(progresses) })
      .catch(() => { if (!cancelled) setProgresses({}) })
    return () => { cancelled = true }
  }, [starred, runs])

  return useMemo(() => ({
    badges: benchmarkBadges(starred, progresses),
    weaknesses: benchmarkWeaknesses(starred, progresses),
  }), [starred, progresses])
}
