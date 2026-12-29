import { useEffect, useState } from 'react'
import { useBenchmarkCatalogRevision } from './useBenchmarkCatalogRevision'
import { getBenchmarks, getFavoriteBenchmarks, setFavoriteBenchmarks } from '../lib/internal'
import type { BenchmarkListItem } from '../types/domain'
import type { Benchmark } from '../types/ipc'

export function useBenchmarkData() {
  const [items, setItems] = useState<BenchmarkListItem[]>([])
  const [byId, setById] = useState<Record<string, Benchmark>>({})
  const [loading, setLoading] = useState<boolean>(true)
  const [failed, setFailed] = useState(false)
  const [favorites, setFavorites] = useState<string[]>([])
  // Reloads the list when the catalog is synced from evxl.app or reverted.
  const catalogRevision = useBenchmarkCatalogRevision()

  useEffect(() => {
    let isMounted = true
    setLoading(true)
    setFailed(false)

    Promise.all([getBenchmarks(), getFavoriteBenchmarks()])
      .then(([list, favs]) => {
        if (!isMounted) return

        const mapped: BenchmarkListItem[] = list.map(b => ({
          id: `${b.abbreviation}-${b.benchmarkName}`,
          title: b.benchmarkName,
          abbreviation: b.abbreviation,
          subtitle: b.rankCalculation,
          color: b.color,
          dateAdded: b.dateAdded,
        }))

        const map: Record<string, Benchmark> = {}
        for (const b of list) {
          map[`${b.abbreviation}-${b.benchmarkName}`] = b
        }

        setItems(mapped)
        setById(map)
        setFavorites(favs)
        setLoading(false)
      })
      .catch(err => {
        console.warn('Failed to load benchmarks data', err)
        if (isMounted) { setFailed(true); setLoading(false) }
      })

    return () => { isMounted = false }
  }, [catalogRevision])

  const toggleFavorite = async (id: string) => {
    const next = favorites.includes(id) ? favorites.filter(x => x !== id) : [...favorites, id]
    setFavorites(next)
    try { await setFavoriteBenchmarks(next) } catch (e) { console.warn('setFavoriteBenchmarks failed', e) }
  }

  return { items, byId, loading, failed, favorites, toggleFavorite }
}
