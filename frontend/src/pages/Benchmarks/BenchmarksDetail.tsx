import { Camera, ChevronLeft, Star } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { PinBenchmark } from '../../components/benchmarks/PinBenchmark'
import ShareBenchmarkProgress from '../../components/benchmarks/ShareBenchmarkProgress';
import { SegmentedControl } from '../../components/shared/SegmentedControl';
import { Tabs } from '../../components/shared/Tabs';
import { useOpenedBenchmarkProgress } from '../../hooks/useOpenedBenchmarkProgress';
import { useUIState } from '../../hooks/useUIState';
import { resolveDifficulty } from '../../lib/benchmarks/selection';
import { benchmarkStanding } from '../../lib/benchmarks/standing';
import { copyNodeToClipboard } from '../../lib/clipboard';
import type { Benchmark } from '../../types/ipc';
import { AnalysisTab } from './tabs/Analysis';
import { OverviewTab } from './tabs/Overview';

type BenchmarksDetailProps = {
  id: string
  bench?: Benchmark
  pinned?: boolean
  onTogglePin?: (id: string) => void
  favorites: string[]
  onToggleFav: (id: string) => void
  onBack: () => void
}

function useBenchmarkShare() {
  const [renderShare, setRenderShare] = useState(false)
  const shareRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!renderShare) return
    let cancelled = false
    const doCapture = async () => {
      const node = shareRef.current
      if (!node) { setRenderShare(false); return }
      try {
        const imgs = Array.from(node.querySelectorAll('img')) as HTMLImageElement[]
        await Promise.all(imgs.map(img => new Promise<void>(resolve => {
          if (img.complete && img.naturalWidth !== 0) return resolve()
          const done = () => resolve()
          img.addEventListener('load', done, { once: true })
          img.addEventListener('error', done, { once: true })
        })))

        if (cancelled) return
        const bg = getComputedStyle(node).backgroundColor
        const res = await copyNodeToClipboard(node, { pixelRatio: 2, backgroundColor: bg })
        if (res.copied) {
          alert('Share image copied to clipboard!')
        } else {
          alert('Clipboard not available. Saved image instead.')
        }
      } catch (e) {
        alert('Failed to copy image: ' + (e as Error)?.message)
      } finally {
        setRenderShare(false)
      }
    }
    void doCapture()
    return () => { cancelled = true }
  }, [renderShare])

  return { renderShare, setRenderShare, shareRef }
}

export function BenchmarksDetail({ id, bench, favorites, pinned = false, onTogglePin, onToggleFav, onBack }: BenchmarksDetailProps) {
  const [tab, setTab] = useUIState<'overview' | 'analysis'>(`benchmark:${id}:tab`, 'overview')
  const { progress, loading, error, difficultyIndex, setDifficultyIndex } = useOpenedBenchmarkProgress({ id, bench: bench ?? null })
  const { renderShare, setRenderShare, shareRef } = useBenchmarkShare()
  const difficulty = resolveDifficulty(bench ?? null, difficultyIndex)
  const standing = useMemo(
    () => bench && difficulty && progress ? benchmarkStanding(progress, bench, difficulty.difficultyName) : null,
    [bench, difficulty, progress],
  )

  return (
    <div className="space-y-3 p-4 h-full overflow-auto">
      <Tabs
        tabs={[
          { id: 'overview', label: 'Overview', content: <OverviewTab bench={bench} difficultyIndex={difficultyIndex} loading={loading} error={error} progress={progress} standing={standing} /> },
          { id: 'analysis', label: 'Analysis', content: <AnalysisTab bench={bench} difficultyIndex={difficultyIndex} loading={loading} error={error} progress={progress} standing={standing} /> },
        ]}
        active={tab}
        onChange={(id) => setTab(id as any)}
        leftSlot={
          <div className="flex items-center gap-2">
            <button
              onClick={onBack}
              className="p-1 rounded hover:bg-surface-3 text-primary"
              aria-label="Back"
              title="Back"
            >
              <ChevronLeft size={16} />
            </button>
            <div className="text-lg font-medium flex items-center gap-2">
              <span>Benchmark: {bench ? `${bench.abbreviation} ${bench.benchmarkName}` : id}</span>
              <button
                onClick={() => { if (bench && progress) setRenderShare(true) }}
                disabled={!bench || !progress}
                className="p-1 rounded hover:bg-surface-3 text-primary mb-1 disabled:opacity-50 disabled:cursor-not-allowed"
                aria-label="Copy share image"
                title="Copy share image to clipboard"
              >
                <Camera size={18} />
              </button>
              <button
                onClick={() => onToggleFav(id)}
                className={`p-1 rounded hover:bg-surface-3 mb-1 transition-colors ${favorites.includes(id) ? 'text-accent' : 'text-primary hover:text-accent'}`}
                aria-label={favorites.includes(id) ? 'Unfavorite' : 'Favorite'}
                title={favorites.includes(id) ? 'Unfavorite' : 'Favorite'}
              >
                <Star
                  size={20}
                  strokeWidth={1.5}
                  fill={favorites.includes(id) ? 'currentColor' : 'none'}
                />
              </button>
              {bench && onTogglePin && (
                <PinBenchmark name={bench.benchmarkName} pinned={pinned} onToggle={() => onTogglePin(id)} />
              )}
            </div>
          </div>
        }
        rightSlot={bench?.difficulties?.length ? (
          <div className="flex items-center gap-2">
            <span className="text-xs text-secondary">Difficulty</span>
            <SegmentedControl
              size="md"
              value={String(difficultyIndex)}
              onChange={(v) => setDifficultyIndex(Number(v))}
              options={bench.difficulties.map((d, i) => ({ label: d.difficultyName, value: String(i) }))}
            />
          </div>
        ) : (
          <span className="text-sm text-secondary">No difficulties info.</span>
        )}
      />

      {bench && progress && standing && renderShare && (
        <div style={{ position: 'fixed', left: -99999, top: -99999, pointerEvents: 'none' }} aria-hidden>
          <div ref={shareRef}>
            <ShareBenchmarkProgress bench={bench} difficultyIndex={difficultyIndex} progress={progress} standing={standing} />
          </div>
        </div>
      )}
    </div>
  )
}
