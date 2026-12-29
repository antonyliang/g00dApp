import { useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useBenchmarkData } from '../../hooks/useBenchmarkData'
import { useUIState } from '../../hooks/useUIState'
import { BenchmarksDetail } from './BenchmarksDetail'
import { BenchmarksExplore } from './BenchmarksExplore'

export function BenchmarksPage() {
  const [sp, setSp] = useSearchParams()
  const selected = sp.get('b') || null
  const [openBenchId, setOpenBenchId] = useUIState<string | null>('global:openBenchmark', null)

  const { items, byId, loading, favorites, toggleFavorite } = useBenchmarkData()

  // Sync URL and State
  useEffect(() => {
    if (selected && selected !== openBenchId) setOpenBenchId(selected)
  }, [selected, openBenchId, setOpenBenchId])

  useEffect(() => {
    if (!selected && openBenchId) {
      const params = new URLSearchParams(sp)
      params.set('b', openBenchId)
      setSp(params, { replace: true })
    }
  }, [selected, openBenchId, setSp, sp])

  const handleOpen = (id: string) => {
    setOpenBenchId(id)
    setSp({ b: id })
  }

  const handleBack = () => {
    const p = new URLSearchParams(sp)
    p.delete('b')
    setSp(p)
    setOpenBenchId(null)
  }

  if (selected) {
    return (
      <BenchmarksDetail
        id={selected}
        bench={byId[selected]}
        favorites={favorites}
        onToggleFav={toggleFavorite}
        onBack={handleBack}
      />
    )
  }

  return (
    <BenchmarksExplore
      items={items}
      favorites={favorites}
      loading={loading}
      onToggleFav={toggleFavorite}
      onOpen={handleOpen}
    />
  )
}

export default BenchmarksPage
