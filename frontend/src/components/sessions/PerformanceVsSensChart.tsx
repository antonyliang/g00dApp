import { Interaction, type BarElement, type BarProps, type InteractionItem, type InteractionModeFunction, type Plugin, type TooltipItem } from 'chart.js';
import { getRelativePosition } from 'chart.js/helpers';
import { useMemo } from 'react';
import { Scatter } from 'react-chartjs-2';
import { useChartTheme } from '../../hooks/useChartTheme';
import { usePageState } from '../../hooks/usePageState';
import { buildSensitivitySeries, sensitivityChartKey, sensitivityPointColors, type SensitivityMetric } from '../../lib/analysis/sensitivity';
import { CHART_DECIMALS } from '../../lib/constants';
import { colorWithAlpha, cssColorToRGB } from '../../lib/theme';
import { formatNumber, formatPercent, formatUiValueForLabel } from '../../lib/utils';
import type { ScenarioRecord } from '../../types/ipc';
import { ChartBox } from '../shared/ChartBox';
import { Dropdown } from '../shared/Dropdown';

type PerformanceVsSensChartProps = {
  items: ScenarioRecord[]
  scenarioName: string
}

type SensitivityTooltip = TooltipItem<'bar'> | TooltipItem<'scatter'>

declare module 'chart.js' {
  interface InteractionModeMap {
    sensitivity: InteractionModeFunction
  }
}

// Nearest by distance to the bar's center makes short bars hard to target.
// Use the entire column unless the pointer actually hits a run.
Interaction.modes.sensitivity = (chart, event, _options, final) => {
  const position = getRelativePosition(event, chart)
  if (!chart.isPointInArea(position)) return []
  const { x, y } = position
  let bar: InteractionItem | undefined
  let point: InteractionItem | undefined
  let barDistance = Infinity
  let pointDistance = Infinity
  Interaction.evaluateInteractionItems(chart, 'xy', position, (element, datasetIndex, index) => {
    const center = element.getCenterPoint(final)
    if (center.x == null || center.y == null) return
    if (chart.data.datasets[datasetIndex].type === 'bar') {
      const distance = Math.abs(center.x - x)
      if (distance < barDistance) {
        barDistance = distance
        bar = { element, datasetIndex, index }
      }
    } else if (element.inRange(x, y, final)) {
      const distance = Math.hypot(center.x - x, center.y - y)
      if (distance < pointDistance) {
        pointDistance = distance
        point = { element, datasetIndex, index }
      }
    }
  })
  const hit = point ?? bar
  return hit ? [hit] : []
}

const COUNT_BAR_WIDTH = 16
const countBarSpacing: Plugin<'scatter'> = {
  id: 'sensitivity-count-bar-spacing',
  afterDatasetUpdate(_chart, { meta }) {
    if (meta.type !== 'bar') return
    const bars = meta.data as (BarElement & Pick<BarProps, 'width'>)[]
    // Chart.js uses the narrowest gap across the entire dataset by default.
    // Size each bar from its own neighbours so nearby settings don't shrink distant bars.
    for (const [index, bar] of bars.entries()) {
      const { x } = bar.getProps(['x'], true)
      if (x == null) continue
      const left = bars[index - 1]?.getProps(['x'], true).x ?? -Infinity
      const right = bars[index + 1]?.getProps(['x'], true).x ?? Infinity
      bar.width = Math.max(1, Math.min(COUNT_BAR_WIDTH, 0.8 * Math.min(x - left, right - x)))
    }
  },
}

export function PerformanceVsSensChart({ items, scenarioName }: PerformanceVsSensChartProps) {
  const colors = useChartTheme()
  const [isExpanded, setIsExpanded] = usePageState<boolean>(`sens:expanded:${scenarioName}`, false)
  // Persist the selected metric per-scenario so the user's choice sticks while browsing
  const [metric, setMetric] = usePageState<SensitivityMetric>(`sens:metric:${scenarioName}`, 'score')
  const series = useMemo(
    () => buildSensitivitySeries(items, scenarioName, metric),
    [items, scenarioName, metric],
  )
  const { points, counts, rawXMin, rawXMax } = series

  const runsBySensitivity = useMemo(() => new Map(counts.map(({ cm360, count }) =>
    [formatNumber(cm360, CHART_DECIMALS.sensTooltip), count])), [counts])

  // Recency is retained independently of sensitivity sorting.
  const maxIndex = useMemo(() => points.reduce((m, p) => Math.max(m, p.i), -1), [points])

  // Remount on changes to either dataset because the mixed chart can miss data-only updates.
  const chartKey = useMemo(() => sensitivityChartKey(scenarioName, metric, series), [series, scenarioName, metric])

  const metricLabel = metric === 'score' ? 'Score' : (metric === 'acc' ? 'Accuracy (%)' : 'Real Avg TTK (s)')
  const data = useMemo(() => {
    const neutralRgb = cssColorToRGB(colors.neutral, [148, 163, 184])
    const warningRgb = cssColorToRGB(colors.warning, [234, 179, 8])
    const pointColors = points.map(point => sensitivityPointColors(point.i, maxIndex, warningRgb, neutralRgb))
    return {
      datasets: [
        {
          type: 'bar' as const,
          label: 'Sensitivity counts',
          data: counts.map(({ cm360, count }) => ({ x: cm360, y: count })),
          parsing: false,
          backgroundColor: colorWithAlpha(colors.neutral, 0.15, 'rgba(148,163,184,0.15)'),
          borderColor: colorWithAlpha(colors.neutral, 0.4, 'rgba(148,163,184,0.4)'),
          borderWidth: 1,
          order: 2,
          grouped: false,
          barThickness: COUNT_BAR_WIDTH,
          animations: { width: { duration: 0 } },
          inflateAmount: 0,
          yAxisID: 'yCount',
        },

        // Scatter points retain their actual sensitivity.
        {
          label: `${metricLabel} vs Sensitivity`,
          data: points,
          parsing: false,
          showLine: false,
          // Fallback colors (overridden per-point below)
          borderColor: colors.warning,
          backgroundColor: colorWithAlpha(colors.warning, 0.65, 'rgba(234,179,8,0.65)'),
          pointBackgroundColor: pointColors.map(color => color.fill),
          pointBorderColor: pointColors.map(color => color.border),
          pointRadius: 3,
          pointHoverRadius: 4,
          // Increase hit area so users don't have to be pixel-perfect when hovering.
          pointHitRadius: 8,
          order: 1,
          yAxisID: 'y',
        },
      ],
    }
  }, [counts, points, maxIndex, metricLabel, colors.neutral, colors.warning])

  const options = useMemo(() => ({
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'sensitivity' as const },
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: colors.tooltipBg,
        titleColor: colors.textPrimary,
        bodyColor: colors.textSecondary,
        borderColor: colors.tooltipBorder,
        borderWidth: 1,
        callbacks: {
          title: (items: SensitivityTooltip[]) => items[0]?.dataset.type === 'bar' ? 'Sensitivity' : 'Run',
          label: (ctx: SensitivityTooltip) => {
            const { x, y } = ctx.parsed
            const cm360 = formatNumber(x, CHART_DECIMALS.sensTooltip)
            const sensitivity = `cm/360: ${cm360}`
            if (ctx.dataset.type === 'bar') {
              return [sensitivity, `Runs: ${y}`]
            }

            const decimals = metric === 'score' ? CHART_DECIMALS.numTooltip : metric === 'acc' ? CHART_DECIMALS.pctTooltip : CHART_DECIMALS.ttkTooltip
            return [sensitivity, `${metricLabel}: ${formatUiValueForLabel(y, metricLabel, decimals)}`, `Runs: ${runsBySensitivity.get(cm360)}`]
          },
        },
      },
    },
    scales: {
      x: {
        type: 'linear' as const,
        ticks: { color: colors.textSecondary, callback: (v: any) => formatNumber(Number(v), CHART_DECIMALS.sensTick) },
        grid: { color: colors.grid },
        suggestedMin: Math.max(0, Math.floor(rawXMin - 1)),
        suggestedMax: Math.ceil((rawXMax || 20) * 1.05),
        title: { display: isExpanded, text: 'Sensitivity (cm/360)', color: colors.textSecondary }
      },
      y: {
        ticks: { color: colors.textSecondary, callback: metric === 'acc' ? (v: any) => formatPercent(v, CHART_DECIMALS.pctTick) : undefined },
        grid: { color: colors.grid },
        title: { display: isExpanded, text: metricLabel, color: colors.textSecondary }
      },
      yCount: {
        position: 'right' as const,
        ticks: { color: colors.textSecondary, precision: 0 },
        grid: { display: false },
        beginAtZero: true,
        suggestedMax: counts.length ? Math.ceil(counts.reduce((max, entry) => Math.max(max, entry.count), 0) * 1.15) : undefined,
        title: { display: isExpanded, text: 'Run Count', color: colors.textSecondary }
      },
    },
  }), [colors, rawXMax, rawXMin, metric, metricLabel, counts, runsBySensitivity, isExpanded])

  const infoContent = (
    <div>
      <div className="mb-2">Each point shows a run's effective sensitivity and {metricLabel}. Hover anywhere above a bar to see its run count, or over a point for run details.</div>
      <ul className="list-disc pl-5 text-secondary">
        <li>Each bar counts runs at one sensitivity, rounded to two decimal places in cm/360. This includes runs missing the selected metric.</li>
        <li>Scatter points use recorded sensitivities. Newer runs are brighter.</li>
      </ul>
    </div>
  )

  return (
    <ChartBox
      title="Performance vs Sens (cm/360)"
      expandable={true}
      isExpanded={isExpanded}
      onExpandChange={setIsExpanded}
      actions={
        <Dropdown
          size="sm"
          label="Metric"
          value={metric}
          onChange={(v) => setMetric(v as SensitivityMetric)}
          options={[
            { label: 'Score', value: 'score' },
            { label: 'Accuracy (%)', value: 'acc' },
            { label: 'Real Avg TTK (s)', value: 'ttk' },
          ]}
        />
      }
      info={infoContent}
      height={300}
    >
      <div className="h-full">
        <Scatter key={chartKey} data={data as any} options={options as any} plugins={[countBarSpacing]} />
      </div>
    </ChartBox>
  )
}
