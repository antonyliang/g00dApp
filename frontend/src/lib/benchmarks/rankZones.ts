import type { RankDef } from '../../types/ipc'

/**
 * Band of scores highlighted as a given rank, in value (not pixel) space.
 * `end === null` means the band extends to the top of the axis (the top rank).
 */
export type RankBand = { start: number; end: number | null }

/**
 * Map ranks to the score bands they highlight. `thresholds` is
 * [baseline, rank0Max, rank1Max, ...], so rank `i` owns [thresholds[i + 1],
 * thresholds[i + 2]) — a score is shown as rank `i` once it reaches that rank's
 * max (matching achievedRankIndex / computeFillColor). The returned array is
 * aligned to rank index; an entry is `null` when no threshold exists for it, and
 * scores below the first rank's max (< thresholds[1]) belong to no band.
 */
export function rankZoneBands(rankCount: number, thresholds: number[]): (RankBand | null)[] {
  return Array.from({ length: rankCount }, (_, i) => {
    const start = thresholds[i + 1]
    if (start == null) return null
    const nextMax = thresholds[i + 2]
    return { start, end: nextMax != null ? nextMax : null }
  })
}

type RankZonesOptions = {
  ranks: RankDef[]
  thresholds: number[]
  /** Scale id to draw against (e.g. 'y' or 'yScore'). Defaults to 'y'. */
  axis?: string
  /**
   * Whether the value axis runs vertically (score on Y, the default — bands are
   * horizontal stripes) or horizontally (score on X, e.g. a distribution chart —
   * bands are vertical stripes). Defaults to 'vertical'.
   */
  orientation?: 'vertical' | 'horizontal'
  /** Fill opacity for each rank band. */
  zoneAlpha?: number
  /** Also draw a dotted line at each rank threshold. */
  thresholdLines?: boolean
  /** Fallback color for threshold lines when a rank has none. */
  lineColor?: string
}

/**
 * Chart.js plugin that shades benchmark rank zones (and optionally draws dotted
 * threshold lines) along a value axis. Shared by the benchmark score history
 * chart and the session/scenario metrics chart so the overlay stays consistent.
 *
 * With `orientation: 'vertical'` (default) the value axis is a Y axis and bands
 * are horizontal stripes; with `orientation: 'horizontal'` the value axis is an
 * X axis (e.g. the score-distribution histogram) and bands become vertical
 * stripes, with threshold lines drawn vertically.
 */
export function makeRankZonesPlugin({
  ranks,
  thresholds,
  axis = 'y',
  orientation = 'vertical',
  zoneAlpha = 0.15,
  thresholdLines = false,
  lineColor = '#94a3b8',
}: RankZonesOptions) {
  const horizontal = orientation === 'horizontal'
  return {
    id: 'rankZones',
    beforeDraw: (chart: any) => {
      const scale = chart.scales?.[axis]
      const { ctx, chartArea } = chart
      if (!scale || !chartArea) return

      ctx.save()
      // Clip to the plot area so we never paint over the axes.
      ctx.beginPath()
      ctx.rect(chartArea.left, chartArea.top, chartArea.width, chartArea.height)
      ctx.clip()

      // A score is highlighted as rank `i` once it reaches that rank's max; rank
      // `i` therefore owns [thresholds[i + 1], thresholds[i + 2]) (see rankZoneBands).
      // Shading [thresholds[i], thresholds[i + 1]) instead is an off-by-one that
      // lights up the next rank for a score just inside a band.
      const bands = rankZoneBands(ranks.length, thresholds)
      bands.forEach((band, i) => {
        if (!band) return
        // The top rank (no upper threshold) extends to the end of the visible range.
        const endVal = band.end != null ? band.end : Math.max(scale.max, band.start * 2)
        const pixA = scale.getPixelForValue(band.start)
        const pixB = scale.getPixelForValue(endVal)
        ctx.globalAlpha = zoneAlpha
        ctx.fillStyle = ranks[i].color
        if (horizontal) {
          // Vertical stripe: span the full chart height between the two score pixels.
          const left = Math.min(pixA, pixB)
          ctx.fillRect(left, chartArea.top, Math.abs(pixB - pixA), chartArea.height)
        } else {
          // Horizontal stripe: span the full chart width between the two score pixels.
          const top = Math.min(pixA, pixB)
          ctx.fillRect(chartArea.left, top, chartArea.width, Math.abs(pixB - pixA))
        }
      })

      if (thresholdLines) {
        ctx.globalAlpha = 0.6
        ctx.setLineDash([4, 4])
        ctx.lineWidth = 1
        // Draw a dotted line at each rank's max threshold (the start of that
        // rank's zone), colored with the rank it completes.
        const lo = horizontal ? chartArea.left : chartArea.top
        const hi = horizontal ? chartArea.right : chartArea.bottom
        bands.forEach((band, i) => {
          if (!band) return
          const pix = scale.getPixelForValue(band.start)
          if (pix < lo || pix > hi) return
          ctx.strokeStyle = ranks[i].color || lineColor
          ctx.beginPath()
          if (horizontal) {
            ctx.moveTo(pix, chartArea.top)
            ctx.lineTo(pix, chartArea.bottom)
          } else {
            ctx.moveTo(chartArea.left, pix)
            ctx.lineTo(chartArea.right, pix)
          }
          ctx.stroke()
        })
      }

      ctx.restore()
    },
  }
}
