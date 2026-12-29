import { useLayoutEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type RefObject } from 'react'
import { SCENARIO_MAX_WIDTH, SCENARIO_MIN_WIDTH } from '../lib/benchmarks/layout'
import { FONT_CHANGED_EVENT } from '../lib/theme'
import type { BenchmarkProgress } from '../types/ipc'
import { useUIState } from './useUIState'

/** Fit all rows under the same scroll container, including separate rank groups. */
export function useFittedScenarioWidth(container: RefObject<HTMLElement> | null, labels: readonly unknown[] | string) {
  const [fitted, setFitted] = useState(SCENARIO_MIN_WIDTH)

  useLayoutEffect(() => {
    const table = container?.current
    if (!table) return
    const measure = () => {
      let widest = SCENARIO_MIN_WIDTH
      for (const name of table.querySelectorAll<HTMLElement>('[data-scenario-name]')) {
        // scrollWidth includes the clipped part of a truncated name. Its
        // offset in the cell accounts for the colored tick and its margin.
        const inset = name.getBoundingClientRect().left - name.parentElement!.getBoundingClientRect().left
        widest = Math.max(widest, Math.ceil(inset + name.scrollWidth) + 1)
      }
      setFitted(widest)
    }
    measure()
    document.fonts?.addEventListener('loadingdone', measure)
    window.addEventListener(FONT_CHANGED_EVENT, measure)
    return () => {
      document.fonts?.removeEventListener('loadingdone', measure)
      window.removeEventListener(FONT_CHANGED_EVENT, measure)
    }
  }, [container, labels])

  return fitted
}

export function useResizableScenarioColumn(
  container: RefObject<HTMLElement>,
  labels: BenchmarkProgress['categories'] | string,
  preferenceKey: string,
) {
  // Only a manual resize is persisted. Automatic sizing follows changing
  // scenarios and the current font, independently for each difficulty.
  const [saved, setSaved] = useUIState<number | null>(preferenceKey, null)
  const fitted = useFittedScenarioWidth(saved == null ? container : null, labels)
  const endDrag = useRef<(() => void) | null>(null)

  useLayoutEffect(() => () => endDrag.current?.(), [preferenceKey])

  const scenarioWidth = saved ?? fitted
  const onHandleMouseDown = (event: ReactMouseEvent) => {
    if (event.button !== 0) return
    event.preventDefault()
    endDrag.current?.()
    const startX = event.clientX
    const max = Math.max(SCENARIO_MAX_WIDTH, scenarioWidth)
    const move = (e: MouseEvent) => {
      const width = Math.round(scenarioWidth + e.clientX - startX)
      setSaved(Math.min(max, Math.max(SCENARIO_MIN_WIDTH, width)))
    }
    const up = () => {
      window.removeEventListener('mousemove', move)
      window.removeEventListener('mouseup', up)
      window.removeEventListener('blur', up)
      endDrag.current = null
    }
    endDrag.current = up
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', up)
    window.addEventListener('blur', up)
  }

  return { scenarioWidth, onHandleMouseDown, resetWidth: () => setSaved(null) }
}
