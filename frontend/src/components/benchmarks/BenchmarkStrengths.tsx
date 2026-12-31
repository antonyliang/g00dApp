import type { ChartData, ChartOptions, ScriptableContext, TooltipItem } from 'chart.js';
import { useCallback, useMemo } from 'react';
import { Bar, Radar } from 'react-chartjs-2';
import { useChartTheme } from '../../hooks/useChartTheme';
import { usePageState } from '../../hooks/usePageState';
import { buildStrengthRows, type StrengthLevel, type StrengthRow } from '../../lib/benchmarks/strengths';
import { tooltipColors } from '../../lib/chartOptions';
import { CHART_DECIMALS } from '../../lib/constants';
import { colorWithAlpha } from '../../lib/theme';
import { formatNumber } from '../../lib/utils';
import type { BenchmarkProgress } from '../../types/ipc';
import { ChartBox } from '../shared/ChartBox';
import { Dropdown } from '../shared/Dropdown';
import { SegmentedControl } from '../shared/SegmentedControl';

/** Sweeps around the radar through each row's color, starting at the top. */
function sweepRowColors(rows: readonly StrengthRow[], alpha: number, fallback: string) {
  return ({ chart: { ctx, chartArea } }: ScriptableContext<'radar'>) => {
    if (!chartArea || !rows.length) return fallback
    const gradient = ctx.createConicGradient(-Math.PI / 2, (chartArea.left + chartArea.right) / 2, (chartArea.top + chartArea.bottom) / 2)
    rows.forEach((row, i) => gradient.addColorStop(i / rows.length, colorWithAlpha(row.color, alpha, row.color)))
    gradient.addColorStop(1, colorWithAlpha(rows[0].color, alpha, rows[0].color))
    return gradient
  }
}

export function BenchmarkStrengths({ progress }: { progress: BenchmarkProgress }) {
  const rankDefs = progress?.ranks || []
  const theme = useChartTheme()

  const [level, setLevel] = usePageState<StrengthLevel>('bench:strengths:level', 'category')
  type Mode = 'bar' | 'radar'
  const [mode, setMode] = usePageState<Mode>('bench:strengths:mode', 'bar')

  const strength = useMemo(
    () => buildStrengthRows(progress, level, theme),
    [progress, level, theme.accent, theme.neutral],
  )

  const label = useCallback(({ dataIndex }: Pick<TooltipItem<'bar' | 'radar'>, 'dataIndex'>) => {
    const { rankName, score } = strength[dataIndex]
    return `${rankName} (${level === 'scenario' ? 'Score' : 'Avg Score'}: ${formatNumber(score, 1)})`
  }, [strength, level])

  // Bar chart config with per-bar colors
  const barData = useMemo<ChartData<'bar'>>(() => ({
    labels: strength.map(row => row.label),
    datasets: [
      {
        label: 'Strength (avg progress to max rank) %',
        data: strength.map(row => row.value),
        backgroundColor: strength.map(r => r.color),
        borderColor: strength.map(r => r.color),
        borderWidth: 1,
      }
    ]
  }), [strength])

  const barOptions = useMemo<ChartOptions<'bar'>>(() => ({
    responsive: true,
    maintainAspectRatio: false,
    interaction: {
      mode: 'index',
      intersect: false,
    },
    plugins: {
      legend: { display: false },
      tooltip: {
        ...tooltipColors(theme),
        callbacks: { label },
      },
    },
    scales: {
      x: { grid: { color: theme.grid }, ticks: { color: theme.textSecondary } },
      y: { grid: { color: theme.grid }, ticks: { color: theme.textSecondary, callback: v => formatNumber(v, CHART_DECIMALS.numTick) }, suggestedMin: 0, suggestedMax: 100 }
    }
  }), [theme, label])

  const radarData = useMemo<ChartData<'radar'>>(() => {
    return {
      labels: strength.map(row => row.label),
      datasets: [
        {
          label: 'Strength %',
          data: strength.map(row => row.value),
          pointRadius: 3,
          pointBackgroundColor: strength.map(r => r.color),
          pointBorderColor: theme.contrast,
          borderWidth: 2,
          borderColor: sweepRowColors(strength, 1, theme.accent),
          backgroundColor: sweepRowColors(strength, 0.25, theme.accentSoft),
        }
      ]
    }
  }, [strength, theme.contrast, theme.accent, theme.accentSoft])

  const radarOptions = useMemo<ChartOptions<'radar'>>(() => ({
    responsive: true,
    maintainAspectRatio: false,
    interaction: {
      mode: 'nearest',
      intersect: false,
    },
    plugins: {
      legend: { display: false },
      tooltip: {
        ...tooltipColors(theme),
        callbacks: { label },
      }
    },
    scales: {
      r: {
        min: 0,
        max: 100,
        ticks: {
          color: theme.textSecondary,
          backdropColor: 'transparent',
          showLabelBackdrop: false,
          callback: (value, index, ticks) => {
            if (typeof value !== 'number') return value
            if (value === 0) return ''
            if (!rankDefs.length) return value
            const N = rankDefs.length

            const getRankName = (v: number) => {
              if (v === 0) return ''
              const idx = Math.max(0, Math.min(N - 1, Math.ceil((v / 100) * N) - 1))
              return rankDefs[idx]?.name
            }

            const currentRank = getRankName(value)

            if (index > 0) {
              const prevValue = ticks[index - 1].value
              const prevRank = getRankName(prevValue)
              if (currentRank === prevRank) return ''
            }

            return currentRank
          }
        },
        grid: { color: theme.grid },
        angleLines: { color: theme.grid },
      }
    }
  }), [theme, label, rankDefs])

  const infoContent = (
    <div>
      <div className="mb-2">Shows your average progress toward the maximum rank across the selected grouping.</div>
      <ul className="list-disc pl-5 text-secondary">
        <li>The chart scale represents your Rank progress.</li>
        <li>Outer edge (100%) = Max Rank. Center (0%) = Unranked.</li>
        <li>Group by Category (e.g. Tracking, Clicking), Subcategory, or individual Scenario.</li>
      </ul>
    </div>
  )

  return (
    <ChartBox
      title="Strengths and weaknesses"
      expandable={true}
      info={infoContent}
      actions={
        <>
          <Dropdown
            size="sm"
            label="Group by"
            value={level}
            onChange={(v) => setLevel((v as StrengthLevel) || 'category')}
            options={[
              { label: 'Category', value: 'category' },
              { label: 'Subcategory', value: 'subcategory' },
              { label: 'Scenario', value: 'scenario' },
            ]}
          />
          <div className="flex items-center gap-2 text-xs text-secondary">
            <span>View</span>
            <SegmentedControl
              size="sm"
              value={mode}
              onChange={(v) => setMode((v as Mode) || 'bar')}
              options={[
                { label: 'Bar', value: 'bar' },
                { label: 'Radar', value: 'radar' },
              ]}
            />
          </div>
        </>
      }
      height={360}
    >
      {strength.length === 0 ? (
        <div className="h-full flex items-center justify-center text-sm text-secondary">No data.</div>
      ) : mode === 'bar' ? (
        <Bar data={barData} options={barOptions} />
      ) : (
        <Radar data={radarData} options={radarOptions} />
      )}
    </ChartBox>
  )
}
