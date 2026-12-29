import { useEffect, useMemo, useRef } from 'react'

type OverlayPlugin = {
  beforeDraw?: (chart: any) => void
  afterDatasetsDraw?: (chart: any) => void
}

/** Chart.js keeps plugin instances; this bridge reads current overlays without rebuilding the canvas. */
export function useLiveChartPlugins(overlays: readonly OverlayPlugin[]) {
  const current = useRef(overlays)
  current.current = overlays
  const chartRef = useRef<{ draw: () => void } | null>(null)
  const plugins = useMemo(() => [{
    id: 'g00dAppOverlays',
    beforeDraw: (chart: any) => current.current.forEach(plugin => plugin.beforeDraw?.(chart)),
    afterDatasetsDraw: (chart: any) => current.current.forEach(plugin => plugin.afterDatasetsDraw?.(chart)),
  }], [])
  useEffect(() => { chartRef.current?.draw() }, [overlays])
  return { plugins, chartRef }
}
