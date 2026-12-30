import type { ChartData, ChartOptions } from 'chart.js'
import { useMemo } from 'react'
import { Line } from 'react-chartjs-2'
import '../../components/shared/ChartBox' // Register the shared chart scales, elements and app typeface.
import { useChartTheme } from '../../hooks/useChartTheme'
import { colorWithAlpha } from '../../lib/theme'
import { formatDate, formatNumber } from '../../lib/utils'
import { performancePercent, signed } from './comparison'

type RatingChartProps = { days: readonly { date: string; rating: number }[] }

export function RatingChart({ days }: RatingChartProps) {
  const colors = useChartTheme()
  const first = days[0]
  const last = days[days.length - 1]
  const data = useMemo<ChartData<'line'>>(() => ({
    labels: days.map(day => day.date),
    datasets: [{
      label: 'Aim Rating',
      data: days.map(day => day.rating),
      fill: 'start',
      backgroundColor: colorWithAlpha(colors.accent, 0.1, colors.accentSoft),
      borderColor: colors.accent,
      borderWidth: 2,
      pointBackgroundColor: colors.accent,
      pointBorderColor: colors.tooltipBg,
      pointRadius: days.map((_, index) => index === days.length - 1 ? 4 : days.length <= 15 ? 2.5 : 0),
      pointHoverRadius: 5,
    }],
  }), [colors, days])

  const options = useMemo<ChartOptions<'line'>>(() => ({
    responsive: true,
    maintainAspectRatio: false,
    animation: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: colors.tooltipBg,
        titleColor: colors.textPrimary,
        bodyColor: colors.textSecondary,
        borderColor: colors.tooltipBorder,
        borderWidth: 1,
        displayColors: false,
        padding: 10,
        callbacks: {
          title: ([item]) => formatDate(item.label),
          label: ({ dataIndex }) => {
            const rating = days[dataIndex].rating
            const change = rating - first.rating
            return [
              `Aim Rating  ${formatNumber(rating)}`,
              `${signed(change)} pts (${signed(performancePercent(change))}%) since ${formatDate(first.date)}`,
            ]
          },
        },
      },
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
  }), [colors, days, first])

  if (!first) return null
  return <Line data={data} options={options}
    aria-label={`Aim Rating from ${formatNumber(first.rating)} on ${formatDate(first.date)} to ${formatNumber(last.rating)} on ${formatDate(last.date)}`} />
}
