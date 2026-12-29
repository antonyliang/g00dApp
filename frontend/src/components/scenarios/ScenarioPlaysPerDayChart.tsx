import { useNow } from '../../hooks/useNow'
import { useMemo } from 'react';
import { Bar } from 'react-chartjs-2';
import { useChartTheme } from '../../hooks/useChartTheme';
import { playsPerDay } from '../../lib/analysis/metrics';
import type { ScenarioRecord } from '../../types/ipc';
import { ChartBox } from '../shared/ChartBox';

type ScenarioPlaysPerDayChartProps = {
  items: ScenarioRecord[]
  scenarioName: string
  days?: number
}

export function ScenarioPlaysPerDayChart({ items, scenarioName, days = 30 }: ScenarioPlaysPerDayChartProps) {
  const now = useNow()
  const colors = useChartTheme()
  const { labels, counts } = useMemo(() => playsPerDay(items, scenarioName, days, now), [items, scenarioName, days, now])
  const total = useMemo(() => counts.reduce((a, b) => a + b, 0), [counts])

  const data = useMemo(() => ({
    labels,
    datasets: [
      {
        label: 'Plays',
        data: counts,
        backgroundColor: colors.accentSoft,
        borderColor: colors.accent,
        borderWidth: 1,
        borderRadius: 2,
        maxBarThickness: 18,
      },
    ],
  }), [labels, counts, colors])

  const options = useMemo(() => ({
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: colors.tooltipBg,
        titleColor: colors.textPrimary,
        bodyColor: colors.textSecondary,
        borderColor: colors.tooltipBorder,
        borderWidth: 1,
        callbacks: {
          label: (ctx: any) => {
            const n = Number(ctx.parsed.y) || 0
            return `${n} ${n === 1 ? 'play' : 'plays'}`
          },
        },
      },
    },
    scales: {
      x: {
        grid: { display: false },
        ticks: { color: colors.textSecondary, maxRotation: 0, autoSkip: true, maxTicksLimit: 10 },
      },
      y: {
        beginAtZero: true,
        grid: { color: colors.grid },
        ticks: { color: colors.textSecondary, precision: 0, stepSize: 1 },
      },
    },
  }), [colors])

  const info = (
    <div>
      <div className="mb-2">Number of times you played this scenario on each of the last {days} days.</div>
      <ul className="list-disc pl-5 text-secondary">
        <li>Each bar is one calendar day; the rightmost bar is today.</li>
        <li>Use it to spot how consistently you train this scenario.</li>
      </ul>
    </div>
  )

  return (
    <ChartBox title={`Plays per day (last ${days} days) · ${total} total`} info={info}>
      <Bar data={data as any} options={options as any} />
    </ChartBox>
  )
}
