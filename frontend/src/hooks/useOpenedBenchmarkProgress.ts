import { useEffect, useState } from 'react'
import { EventsOn } from '../../wailsjs/runtime'
import { getBenchmarkProgress, getBenchmarks } from '../lib/internal'
import { resolveDifficulty } from '../lib/benchmarks/selection'
import type { Benchmark, BenchmarkProgress } from '../types/ipc'
import { useBenchmarkCatalogRevision } from './useBenchmarkCatalogRevision'
import { useUIState } from './useUIState'

type OpenedState =
  | { status: 'idle'; bench: null }
  | { status: 'loading'; bench: Benchmark | null }
  | { status: 'not-found'; bench: null; error: string }
  | { status: 'ready'; bench: Benchmark; progress: BenchmarkProgress }
  | { status: 'error'; bench: Benchmark | null; progress: BenchmarkProgress | null; error: string }

export function useOpenedBenchmarkProgress(input?: { id?: string | null; bench?: Benchmark | null }) {
  const resolvedId = input?.id ?? null
  const provided = input?.bench ?? null
  const [difficultyIndex, setDifficultyIndex] = useUIState<number>(`benchmark:${resolvedId ?? ''}:difficultyIdx`, 0)
  const [state, setState] = useState<OpenedState>({ status: 'idle', bench: null })
  const catalogRevision = useBenchmarkCatalogRevision()

  useEffect(() => {
    if (!resolvedId && !provided) { setState({ status: 'idle', bench: null }); return }
    let cancelled = false
    let request = 0
    let timer: ReturnType<typeof setTimeout> | undefined
    const unsubscribe: (() => void)[] = []
    setState({ status: 'loading', bench: provided })
    const open = async () => {
      let bench = provided
      try {
        if (!bench) {
          const catalog = await getBenchmarks()
          if (cancelled) return
          bench = catalog.find(item => `${item.abbreviation}-${item.benchmarkName}` === resolvedId) ?? null
        }
        if (!bench) { setState({ status: 'not-found', bench: null, error: 'Benchmark is no longer in the catalog.' }); return }
        const selected = bench
        const difficulty = resolveDifficulty(selected, difficultyIndex)
        const id = difficulty?.kovaaksBenchmarkId
        if (!id) { setState({ status: 'error', bench, progress: null, error: 'No valid benchmark difficulty is available.' }); return }
        const refresh = async () => {
          const generation = ++request
          try {
            const progress = await getBenchmarkProgress(id)
            if (!cancelled && generation === request) setState({ status: 'ready', bench: selected, progress })
          } catch (error) {
            if (cancelled || generation !== request) return
            setState(previous => ({
              status: 'error', bench: selected,
              progress: previous.status === 'ready' || previous.status === 'error' ? previous.progress : null,
              error: error instanceof Error ? error.message : String(error),
            }))
          }
        }
        unsubscribe.push(EventsOn(`benchmark:progress:${id}`, (progress: BenchmarkProgress) => {
          if (cancelled) return
          request++ // A fresh event takes precedence over any older snapshot request.
          setState({ status: 'ready', bench: selected, progress })
        }))
        const trigger = () => {
          request++
          clearTimeout(timer)
          timer = setTimeout(refresh, 700)
        }
        unsubscribe.push(EventsOn('scenario:added', trigger), EventsOn('scenario:updated', trigger))
        await refresh()
      } catch (error) {
        if (!cancelled) setState({ status: 'error', bench, progress: null, error: error instanceof Error ? error.message : String(error) })
      }
    }
    void open()
    return () => { cancelled = true; clearTimeout(timer); unsubscribe.forEach(off => off()) }
  }, [provided, resolvedId, difficultyIndex, catalogRevision])

  return {
    selectedBenchId: resolvedId,
    bench: state.bench,
    difficultyIndex,
    setDifficultyIndex,
    difficulty: resolveDifficulty(state.bench, difficultyIndex),
    progress: state.status === 'ready' || state.status === 'error' ? state.progress : null,
    loading: state.status === 'loading',
    error: state.status === 'error' || state.status === 'not-found' ? state.error : null,
  }
}
