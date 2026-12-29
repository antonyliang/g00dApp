import { percentile } from './scenario-stats'

export type HistogramBin = { start: number; end: number; center: number }
export type HistogramEdges = { bins: HistogramBin[]; min: number; max: number; binWidth: number }

/**
 * Compute histogram bin edges for a set of values using the Freedman-Diaconis
 * rule (falling back to sqrt(n) binning), with the bin count clamped to
 * [1, maxBins]. The bins span the exact [min, max] range so bars drawn at bin
 * centres align with a linear value axis; `min`/`max` include equal-value
 * padding when all inputs are identical. Counting is kept separate (see
 * countInto) so two ranges can share one set of edges and stay comparable.
 */
export function computeHistogramEdges(values: number[], maxBins = 50): HistogramEdges {
  const xs = values.filter(Number.isFinite)
  if (xs.length === 0) return { bins: [], min: 0, max: 0, binWidth: 0 }

  let min = Infinity
  let max = -Infinity
  for (const v of xs) {
    if (v < min) min = v
    if (v > max) max = v
  }

  // All values identical: pad so the single bin has width.
  if (max === min) {
    const pad = Math.max(0.5, Math.abs(min) * 0.05)
    min -= pad
    max += pad
  }

  const n = xs.length
  const iqr = percentile(xs, 0.75) - percentile(xs, 0.25)
  const fdWidth = iqr > 0 ? (2 * iqr) / Math.cbrt(n) : 0
  let binWidth = Number.isFinite(fdWidth) && fdWidth > 0
    ? fdWidth
    : (max - min) / Math.max(3, Math.round(Math.sqrt(n)))
  if (!Number.isFinite(binWidth) || binWidth <= 0) binWidth = (max - min) / Math.max(1, Math.round(Math.sqrt(n)))

  let binCount = Math.max(1, Math.ceil((max - min) / binWidth))
  binCount = Math.max(1, Math.min(maxBins, binCount))
  binWidth = (max - min) / binCount

  const bins: HistogramBin[] = []
  for (let i = 0; i < binCount; i++) {
    const start = min + i * binWidth
    const end = start + binWidth
    bins.push({ start, end, center: (start + end) / 2 })
  }
  return { bins, min, max, binWidth }
}

/**
 * Count values into existing bin edges (so two ranges share identical bins and
 * stay visually comparable). Values outside the range clamp to the end bins.
 */
export function countInto(edges: HistogramEdges, values: number[]): number[] {
  const counts = new Array<number>(edges.bins.length).fill(0)
  if (edges.binWidth <= 0) return counts
  for (const v of values) {
    if (!Number.isFinite(v)) continue
    let bi = Math.floor((v - edges.min) / edges.binWidth)
    if (bi < 0) bi = 0
    if (bi >= counts.length) bi = counts.length - 1
    counts[bi]++
  }
  return counts
}

/**
 * Chart.js scriptable `barThickness` that sizes each bar to its bin's pixel
 * width so adjacent histogram bars touch and align with a linear x-axis.
 */
export function binBarThickness(bins: HistogramBin[], minPx = 1) {
  return (ctx: any) => {
    try {
      const scale = ctx.chart.scales.x
      const b = bins[ctx.dataIndex]
      if (!scale || !b) return undefined
      const left = scale.getPixelForValue(b.start)
      const right = scale.getPixelForValue(b.end)
      return Math.max(minPx, Math.round(right - left))
    } catch {
      return undefined
    }
  }
}
