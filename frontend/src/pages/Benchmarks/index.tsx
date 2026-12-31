import { PinnedBenchmarks } from './PinnedBenchmarks'
import { useEffect, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useBenchmarkData } from '../../hooks/useBenchmarkData'
import { useUIState } from '../../hooks/useUIState'
import { BenchmarksDetail } from './BenchmarksDetail'
import { BenchmarksExplore } from './BenchmarksExplore'

export function BenchmarksPage() {
  const [openBenchId, setOpenBenchId] = useUIState<string | null>('global:openBenchmark', null)

  // Restore the last choice only on entry. Once mounted, the URL owns
  // selection so a pending router transition can't reopen a closed tab.
  const restore = useRef(openBenchId)
  const [sp, setSp] = useSearchParams()
  const selected = sp.get('b') || null
  useEffect(() => {
    if (!selected && restore.current) {
      const params = new URLSearchParams(sp)
      params.set('b', restore.current)
      setSp(params, { replace: true })
    } else {
      setOpenBenchId(selected)
    }
    restore.current = null
  }, [selected, setOpenBenchId, sp, setSp])

  const { items, byId, loading, favorites, toggleFavorite } = useBenchmarkData()

  // Pinning is independent of favorites, which also feed the Trainer.
  const [pinned, setPinned] = useUIState<string[]>('benchmarks:pinned', [])
  const togglePin = (id: string) => setPinned(ids => ids.includes(id)
    ? ids.filter(item => item !== id)
    : [...ids, id])
  // Catalog syncs can temporarily remove a benchmark. Keep its saved pin.
  const visiblePins = pinned.filter(id => byId[id])

  const handleOpen = (id: string) => {
    if (id === selected) return
    const params = new URLSearchParams(sp)
    params.set('b', id)
    setSp(params)
  }

  const handleBack = () => {
    if (!selected) return
    const params = new URLSearchParams(sp)
    params.delete('b')
    setSp(params)
  }

  const navigation = visiblePins.length > 0 && <PinnedBenchmarks ids={visiblePins} byId={byId}
    selected={selected} onOpen={handleOpen} onExplore={handleBack}
    onMove={(from, to) => setPinned(ids => {
      const source = ids.indexOf(from)
      const target = ids.indexOf(to)
      if (source < 0 || target < 0) return ids
      const next = [...ids]
      next.splice(source, 1)
      next.splice(target, 0, from)
      return next
    })} />

  return (
    <div className="h-full min-w-0">
      {selected ? (
        <BenchmarksDetail
          key={selected}
          id={selected}
          bench={byId[selected]}
          favorites={favorites}
          onToggleFav={toggleFavorite}
          navigation={navigation}
          pinned={pinned.includes(selected)}
          onTogglePin={togglePin}
          onBack={handleBack}
        />
      ) : (
        <BenchmarksExplore
          items={items}
          favorites={favorites}
          loading={loading}
          onToggleFav={toggleFavorite}
          navigation={navigation}
          pinned={pinned}
          onTogglePin={togglePin}
          onOpen={handleOpen}
        />
      )}
    </div>
  )
}
