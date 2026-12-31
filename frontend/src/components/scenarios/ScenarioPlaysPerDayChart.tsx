import type { ChartData, ChartOptions } from 'chart.js';
import { useNow } from '../../hooks/useNow'
import { useMemo } from 'react';
import { Bar } from 'react-chartjs-2';
import { useChartTheme } from '../../hooks/useChartTheme';
import { playsPerDay } from '../../lib/analysis/metrics';
import { tooltipColors } from '../../lib/chartOptions';
import { pluralize } from '../../lib/utils';
import type { ScenarioRecord } from '../../types/ipc';
import { ChartBox } from '../shared/ChartBox';

const DAYS = 30

type ScenarioPlaysPerDayChartProps = {
  items: ScenarioRecord[]
  scenarioName: string
}

export function ScenarioPlaysPerDayChart({ items, scenarioName }: ScenarioPlaysPerDayChartProps) {
  const now = useNow()
  const colors = useChartTheme()
  const { labels, counts } = useMemo(() => playsPerDay(items, scenarioName, DAYS, now), [items, scenarioName, now])
  const total = useMemo(() => counts.reduce((a, b) => a + b, 0), [counts])

  const data = useMemo<ChartData<'bar'>>(() => ({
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

  const options = useMemo<ChartOptions<'bar'>>(() => ({
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: {
        ...tooltipColors(colors),
        callbacks: {
          label: ctx => pluralize(ctx.parsed.y ?? 0, 'play'),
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
      <div className="mb-2">Number of times you played this scenario on each of the last {DAYS} days.</div>
      <ul className="list-disc pl-5 text-secondary">
        <li>Each bar is one calendar day; the rightmost bar is today.</li>
        <li>Use it to spot how consistently you train this scenario.</li>
      </ul>
    </div>
  )

  return (
    <ChartBox title={`Plays per day (last ${DAYS} days) · ${total} total`} info={info}>
      <Bar data={data} options={options} />
    </ChartBox>
  )
}
