import { LayoutGrid } from 'lucide-react'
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

  const activePin = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    activePin.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [selected, pinned, byId])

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

  return (
    <div className="h-full flex flex-col min-w-0">
      {visiblePins.length > 0 && (
        <nav aria-label="Pinned benchmarks" className="flex shrink-0 items-stretch gap-2 px-4 border-b border-primary text-sm">
          <button
            type="button"
            aria-current={!selected ? 'page' : undefined}
            className="flex items-center gap-2 py-2 pr-3 text-secondary hover:text-primary aria-[current=page]:text-accent"
            onClick={handleBack}
          >
            <LayoutGrid size={15} /> Explore
          </button>
          <div className="flex gap-1 overflow-x-auto scrollbar-compact">
            {visiblePins.map(id => {
              const { abbreviation, benchmarkName } = byId[id]
              const title = [abbreviation, benchmarkName].filter(Boolean).join(' · ')
              return (
                <button
                  key={id}
                  ref={id === selected ? activePin : undefined}
                  type="button"
                  title={title}
                  aria-current={selected === id ? 'page' : undefined}
                  className={`px-3 py-2 border-b-2 truncate max-w-60 shrink-0 ${selected === id
                    ? 'border-accent text-accent bg-surface-2'
                    : 'border-transparent text-secondary hover:text-primary hover:bg-surface-2'}`}
                  onClick={() => handleOpen(id)}
                >
                  {title}
                </button>
              )
            })}
          </div>
        </nav>
      )}
      <div className="flex-1 min-h-0">
        {selected ? (
          <BenchmarksDetail
            key={selected}
            id={selected}
            bench={byId[selected]}
            favorites={favorites}
            onToggleFav={toggleFavorite}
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
            pinned={pinned}
            onTogglePin={togglePin}
            onOpen={handleOpen}
          />
        )}
      </div>
    </div>
  )
}

export default BenchmarksPage
