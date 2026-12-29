/**
 * A vertical reference line drawn at a value on a chart's x-axis (e.g. the
 * median or a ±σ marker on a score-distribution histogram).
 */
export type StatLine = {
  value: number
  label: string
  color: string
  /** Dash pattern for the line; solid when omitted. */
  dash?: number[]
  /** Line/label opacity (defaults to 0.9). */
  alpha?: number
}

/**
 * Chart.js plugin that draws labelled vertical reference lines at given x-axis
 * values. Used by the Score Distribution chart to overlay statistical markers
 * (median, mean, standard deviations). Labels are staggered vertically so close
 * markers (e.g. mean vs median) don't overprint each other.
 */
export function makeStatLinesPlugin({ axis = 'x', lines }: { axis?: string; lines: StatLine[] }) {
  return {
    id: 'statLines',
    afterDatasetsDraw: (chart: any) => {
      const scale = chart.scales?.[axis]
      const { ctx, chartArea } = chart
      if (!scale || !chartArea) return

      ctx.save()
      ctx.font = `10px ${chart.options.font.family}`
      let drawn = 0
      for (const line of lines) {
        if (!Number.isFinite(line.value)) continue
        const x = scale.getPixelForValue(line.value)
        if (x < chartArea.left || x > chartArea.right) continue

        const alpha = line.alpha ?? 0.9
        // Line
        ctx.globalAlpha = alpha
        ctx.strokeStyle = line.color
        ctx.lineWidth = 1.5
        ctx.setLineDash(line.dash ?? [])
        ctx.beginPath()
        ctx.moveTo(x, chartArea.top)
        ctx.lineTo(x, chartArea.bottom)
        ctx.stroke()

        // Label — staggered across three rows so neighbouring lines stay legible.
        ctx.setLineDash([])
        ctx.globalAlpha = Math.min(1, alpha + 0.1)
        ctx.fillStyle = line.color
        ctx.textBaseline = 'top'
        const y = chartArea.top + 3 + (drawn % 3) * 12
        const w = ctx.measureText(line.label).width
        // Keep the label inside the plot area.
        const lx = Math.min(Math.max(x + 3, chartArea.left + 2), chartArea.right - w - 2)
        ctx.textAlign = 'left'
        ctx.fillText(line.label, lx, y)
        drawn++
      }
      ctx.restore()
    },
  }
}
