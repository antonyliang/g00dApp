import { useEffect, useState } from 'react';
import { scenariosIn } from '../lib/benchmarks/progress';
import { benchmarkKey } from '../lib/benchmarks/selection';
import { getAllBenchmarkProgresses, getBenchmarks, getFavoriteBenchmarks } from '../lib/internal';
import { useBenchmarkCatalogRevision } from './useBenchmarkCatalogRevision';

export type BenchmarkFilterOption = {
  /** `benchmarkKey` (matches favorites + Benchmarks tab). */
  id: string
  label: string
  /** Set of scenario names that belong to this benchmark (union across its difficulties). */
  scenarios: Set<string>
}

/**
 * Loads the favorited benchmarks and, for each, the set of scenario names it
 * contains (gathered across all of its difficulties' progress). Used to power a
 * "filter scenarios by benchmark" dropdown that only lists favorited benchmarks.
 */
export function useFavoriteBenchmarkFilters(): BenchmarkFilterOption[] {
  const [options, setOptions] = useState<BenchmarkFilterOption[]>([])
  const catalogRevision = useBenchmarkCatalogRevision()

  useEffect(() => {
    let mounted = true
    Promise.all([getBenchmarks(), getFavoriteBenchmarks(), getAllBenchmarkProgresses()])
      .then(([benches, favs, progresses]) => {
        if (!mounted) return
        const favSet = new Set(favs)
        setOptions(benches.filter(b => favSet.has(benchmarkKey(b))).map(b => ({
          id: benchmarkKey(b),
          label: b.benchmarkName,
          scenarios: new Set((b.difficulties ?? [])
            .flatMap(d => scenariosIn(progresses.progresses[d.kovaaksBenchmarkId]))
            .map(s => s.name)
            .filter(Boolean)),
        })))
      })
      .catch(() => { if (mounted) setOptions([]) })
    return () => { mounted = false }
  }, [catalogRevision])

  return options
}
