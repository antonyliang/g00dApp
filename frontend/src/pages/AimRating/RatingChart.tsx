import type { ChartData, ChartOptions, Plugin } from 'chart.js'
import { useMemo, useState } from 'react'
import { Line } from 'react-chartjs-2'
import '../../components/shared/ChartBox' // Register the shared chart scales, elements and app typeface.
import { useChartTheme } from '../../hooks/useChartTheme'
import { useLiveChartPlugins } from '../../hooks/useLiveChartPlugins'
import { makeStatLinesPlugin } from '../../lib/analysis/statLines'
import { colorWithAlpha } from '../../lib/theme'
import { formatDate, formatNumber } from '../../lib/utils'
import { performancePercent, signed } from './comparison'

type RatingChartProps = {
  days: readonly { date: string; rating: number }[]
  calibrationDate: string | undefined
}

export function RatingChart({ days, calibrationDate }: RatingChartProps) {
  const colors = useChartTheme()
  const first = days[0]
  const last = days[days.length - 1]
  const calibration = useMemo(() => days.findIndex(day => day.date === calibrationDate), [days, calibrationDate])
  const provisionalCount = !calibrationDate || last?.date < calibrationDate ? days.length : Math.max(calibration, 0)
  const overlays = useMemo(() => calibration < 0 ? [] : [makeStatLinesPlugin({
    lines: [{ value: calibration, label: 'Calibrated', color: colors.accent, dash: [3, 3] }],
  })], [calibration, colors])
  const { plugins, chartRef } = useLiveChartPlugins(overlays)
  const [hover, setHover] = useState<{ index: number; x: number; y: number } | null>(null)
  // An HTML tooltip can extend below the canvas even at the bottom of the plot.
  const tooltip = useMemo<Plugin<'line'>>(() => ({
    id: 'ratingTooltip',
    afterEvent(chart, { event, inChartArea }) {
      const [point] = chart.getActiveElements()
      if (!point || !inChartArea || event.type === 'mouseout' || event.x == null || event.y == null) {
        setHover(null)
        return
      }
      setHover({ index: point.index, x: event.x, y: Math.max(event.y, point.element.y) + 12 })
    },
  }), [])
  const data = useMemo<ChartData<'line'>>(() => ({
    labels: days.map(day => day.date),
    datasets: [{
      label: 'Aim Rating',
      data: days.map(day => day.rating),
      fill: 'start',
      backgroundColor: colorWithAlpha(colors.accent, 0.1, colors.accentSoft),
      borderColor: colors.accent,
      borderWidth: 2,
      segment: {
        borderDash: ({ p0DataIndex }) => p0DataIndex < provisionalCount ? [5, 4] : [],
        borderColor: ({ p0DataIndex }) => p0DataIndex < provisionalCount ? colors.neutral : colors.accent,
      },
      pointBackgroundColor: days.map((_, index) => index < provisionalCount ? colors.neutral : colors.accent),
      pointBorderColor: colors.tooltipBg,
      pointRadius: days.map((_, index) => index === calibration ? 5 : index === days.length - 1 ? 4 : days.length <= 15 ? 2.5 : 0),
      pointHoverRadius: 5,
    }],
  }), [colors, days, calibration, provisionalCount])

  const options = useMemo<ChartOptions<'line'>>(() => ({
    responsive: true,
    maintainAspectRatio: false,
    animation: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { display: false },
      tooltip: { enabled: false },
    },
    scales: {
      x: {
        grid: { display: false },
        ticks: {
          color: colors.textSecondary,
          maxRotation: 0,
          maxTicksLimit: 9,
          sampleSize: 15,
          callback: function (value) {
            const date = this.getLabelForValue(Number(value))
            return formatDate(date, days.length > 365 ? { month: 'short', year: 'numeric' } : { month: 'short', day: 'numeric' })
          },
        },
      },
      y: {
        // Keep small fluctuations and flat stretches in proportion.
        suggestedMin: Math.floor(first?.rating - 2),
        suggestedMax: Math.ceil(first?.rating + 2),
        grid: { color: colors.grid },
        ticks: { color: colors.textSecondary, maxTicksLimit: 6, precision: 0 },
      },
    },
  }), [colors, days])

  if (!first) return null
  const day = hover && days[hover.index]
  const change = day ? day.rating - first.rating : 0
  const marker = calibration >= 0 ? `. Calibrated on ${formatDate(days[calibration].date)}` : ''
  return <>
    <Line data={data} options={options} plugins={[...plugins, tooltip]} ref={chart => { chartRef.current = chart ?? null }}
      aria-label={`Aim Rating from ${formatNumber(first.rating)} on ${formatDate(first.date)} to ${formatNumber(last.rating)} on ${formatDate(last.date)}${marker}`} />
    {hover && day && (
      <div role="tooltip" className="pointer-events-none absolute z-10 w-[17rem] max-w-full rounded-md border p-2.5 text-xs shadow-md"
        style={{
          top: hover.y, left: `clamp(0px, ${hover.x}px - 8.5rem, 100% - 17rem)`,
          backgroundColor: colors.tooltipBg, borderColor: colors.tooltipBorder, color: colors.textSecondary,
        }}>
        <strong className="text-primary">{formatDate(day.date)}{day.date === calibrationDate && ' · Calibrated'}</strong>
        <div>{hover.index < provisionalCount && 'Provisional '}Aim Rating {formatNumber(day.rating)}</div>
        <div>{signed(change)} pts ({signed(performancePercent(change))}%) since {formatDate(first.date)}</div>
      </div>
    )}
  </>
}
