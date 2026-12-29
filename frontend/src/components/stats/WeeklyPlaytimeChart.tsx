import type { ChartData, ChartOptions } from 'chart.js'
import { useMemo } from 'react'
import { Bar } from 'react-chartjs-2'
import { useChartTheme } from '../../hooks/useChartTheme'
import type { TrainingWeek } from '../../lib/analysis/training'
import { formatDate, formatDuration, pluralize } from '../../lib/utils'
import { ChartBox } from '../shared/ChartBox'

export function WeeklyPlaytimeChart({ weeks }: { weeks: TrainingWeek[] }) {
  const colors = useChartTheme()

  const data = useMemo<ChartData<'bar'>>(() => ({
    labels: weeks.map(w => formatDate(w.start, { month: 'short', day: 'numeric' })),
    datasets: [{
      label: 'Time played',
      data: weeks.map(w => w.seconds / 3600),
      backgroundColor: colors.accent,
      borderRadius: 4,
      maxBarThickness: 24,
    }],
  }), [weeks, colors])

  const options = useMemo<ChartOptions<'bar'>>(() => ({
    responsive: true,
    maintainAspectRatio: false,
    // Hovering anywhere in a week's column shows it, so short bars are easy to hit.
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
        callbacks: {
          title: ([item]) => `Week of ${item.label}`,
          label: ({ dataIndex }) => {
            const week = weeks[dataIndex]
            return [formatDuration(week.seconds * 1000), `${pluralize(week.runs, 'run')} over ${pluralize(week.activeDays, 'day')}`]
          },
        },
      },
    },
    scales: {
      x: { grid: { display: false }, ticks: { color: colors.textSecondary, maxRotation: 0 } },
      y: {
        beginAtZero: true,
        grid: { color: colors.grid },
        ticks: { color: colors.textSecondary, maxTicksLimit: 6, callback: value => `${value}h` },
      },
    },
  }), [weeks, colors])

  return (
    <ChartBox
      title={`Time per week (last ${weeks.length} weeks)`}
      info="Training time in each week, Monday to Sunday. The last bar is the current week so far."
      height={240}
    >
      <Bar data={data} options={options} />
    </ChartBox>
  )
}
