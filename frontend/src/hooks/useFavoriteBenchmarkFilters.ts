import { useEffect, useState } from 'react';
import { getAllBenchmarkProgresses, getBenchmarks, getFavoriteBenchmarks } from '../lib/internal';
import { useBenchmarkCatalogRevision } from './useBenchmarkCatalogRevision';

export type BenchmarkFilterOption = {
  /** Stable benchmark id: `${abbreviation}-${benchmarkName}` (matches favorites + Benchmarks tab). */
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
        const opts: BenchmarkFilterOption[] = []
        for (const b of benches) {
          const id = `${b.abbreviation}-${b.benchmarkName}`
          if (!favSet.has(id)) continue
          const scenarios = new Set<string>()
          for (const d of (b.difficulties || [])) {
            const prog = progresses.progresses[d.kovaaksBenchmarkId]
            if (!prog) continue
            for (const cat of (prog.categories || [])) {
              for (const g of (cat.groups || [])) {
                for (const s of (g.scenarios || [])) {
                  if (s?.name) scenarios.add(s.name)
                }
              }
            }
          }
          opts.push({ id, label: `${b.abbreviation} ${b.benchmarkName}`, scenarios })
        }
        setOptions(opts)
      })
      .catch(() => { if (mounted) setOptions([]) })
    return () => { mounted = false }
  }, [catalogRevision])

  return options
}
