import { useLiveChartPlugins } from '../../hooks/useLiveChartPlugins'
import { useMemo } from 'react';
import { Line } from 'react-chartjs-2';
import { useChartTheme } from '../../hooks/useChartTheme';
import { linreg } from '../../lib/analysis/scenario-stats';
import { SERIES_LABELS } from '../../lib/analysis/seriesVisibility';
import { makeRankZonesPlugin } from '../../lib/benchmarks/rankZones';
import { CHART_DECIMALS } from '../../lib/constants';
import { extractChartValue, formatNumber, formatPercent, formatSeconds, formatUiValueForLabel } from '../../lib/utils';
import type { RankDef } from '../../types/ipc';
import { useChartBoxContext } from '../shared/ChartBox';

type MetricsLineChartProps = {
  labels: string[]
  score: number[]
  acc: number[]
  ttk: number[]
  // When true, overlay a linear best-fit trend line for the Score series.
  showTrend?: boolean
  // When provided, shade benchmark rank zones and draw dotted threshold lines on the Score axis.
  scoreRanks?: { ranks: RankDef[]; thresholds: number[] } | null
  // Labels of the series to hide (see SERIES_LABELS).
  hiddenSeries: readonly string[]
  // Called with a series label when its legend entry is clicked. Visibility is
  // owned by the caller, so it survives the canvas remounting.
  onToggleSeries: (label: string) => void
}

export function MetricsLineChart({ labels, score, acc, ttk, showTrend, scoreRanks, hiddenSeries, onToggleSeries }: MetricsLineChartProps) {
  const colors = useChartTheme()
  const { isExpanded } = useChartBoxContext()

  // Linear least-squares fit over the displayed Score points (oldest -> newest).
  // `slope` is the per-play change in Score across the selected window.
  const scoreTrend = useMemo(() => {
    if (!showTrend || score.length < 2) return null
    const xs = score.map((_, i) => i)
    const { a, b } = linreg(xs, score)
    return { line: xs.map(x => a + b * x), slope: b }
  }, [showTrend, score])

  const data = useMemo(() => ({
    labels,
    datasets: [
      {
        label: SERIES_LABELS.score,
        data: score,
        yAxisID: 'yScore',
        borderColor: colors.success,
        backgroundColor: colors.successSoft,
        tension: 0.25,
        pointRadius: 2,
      },
      ...(scoreTrend ? [{
        label: SERIES_LABELS.trend,
        data: scoreTrend.line,
        yAxisID: 'yScore',
        borderColor: colors.neutral,
        backgroundColor: colors.neutralSoft,
        borderDash: [6, 6],
        tension: 0,
        pointRadius: 0,
      }] : []),
      {
        label: SERIES_LABELS.acc,
        data: acc,
        yAxisID: 'yAcc',
        borderColor: colors.accent,
        backgroundColor: colors.accentSoft,
        tension: 0.25,
        pointRadius: 2,
      },
      {
        label: SERIES_LABELS.ttk,
        data: ttk,
        yAxisID: 'yTTK',
        borderColor: colors.danger,
        backgroundColor: colors.dangerSoft,
        tension: 0.25,
        pointRadius: 2,
      },
    // Set on every dataset, shown ones included: react-chartjs-2 merges new
    // datasets into the old, so an omitted `hidden: false` would leave a series
    // that was just re-shown hidden.
    ].map(ds => ({ ...ds, hidden: hiddenSeries.includes(ds.label) }))
  }), [labels, score, acc, ttk, scoreTrend, colors, hiddenSeries])

  // Shade rank zones + dotted threshold lines on the Score (yScore) axis for the
  // currently selected benchmark.
  const overlays = useMemo(() => {
    if (!scoreRanks?.ranks || !scoreRanks.thresholds?.length) return []
    return [makeRankZonesPlugin({
      ranks: scoreRanks.ranks,
      thresholds: scoreRanks.thresholds,
      axis: 'yScore',
      zoneAlpha: 0.13,
      thresholdLines: true,
      lineColor: colors.neutral,
    })]
  }, [scoreRanks, colors])

  const { plugins, chartRef } = useLiveChartPlugins(overlays)

  const options = useMemo(() => ({
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: {
        position: 'top' as const,
        labels: { color: colors.textPrimary },
        // Replaces Chart.js's own toggle, which lives in the chart instance and
        // is lost on remount.
        onClick: (_e: unknown, item: { text: string }) => onToggleSeries(item.text),
      },
      tooltip: {
        intersect: false,
        mode: 'index' as const,
        backgroundColor: colors.tooltipBg,
        titleColor: colors.textPrimary,
        bodyColor: colors.textSecondary,
        borderColor: colors.tooltipBorder,
        borderWidth: 1,
        callbacks: {
          label: (ctx: any) => {
            const dsLabel = ctx.dataset && ctx.dataset.label ? String(ctx.dataset.label) : ''
            // The trend line reports its slope (per-play Score change) instead of
            // the fitted value at the hovered point.
            if (dsLabel === SERIES_LABELS.trend && scoreTrend) {
              return `Score (Trend Slope): ${formatNumber(scoreTrend.slope, 2)}`
            }
            const n = extractChartValue(ctx)
            const decimals = dsLabel.includes('Score') ? CHART_DECIMALS.numTooltip : dsLabel.includes('Accuracy') ? CHART_DECIMALS.pctTooltip : dsLabel.includes('TTK') ? CHART_DECIMALS.ttkTooltip : undefined
            return `${dsLabel || ''}: ${formatUiValueForLabel(n, dsLabel, decimals)}`
          }
        },
      },
    },
    scales: {
      x: {
        grid: { color: colors.grid },
        ticks: { color: colors.textSecondary },
        title: { display: isExpanded, text: 'Session History', color: colors.textSecondary }
      },
      yScore: {
        type: 'linear' as const,
        position: 'left' as const,
        grid: { color: colors.grid },
        ticks: { color: colors.textSecondary, callback: (v: any) => formatNumber(v, CHART_DECIMALS.numTick) },
        title: { display: isExpanded, text: 'Score', color: colors.textSecondary }
      },
      yAcc: {
        type: 'linear' as const,
        position: 'right' as const,
        grid: { drawOnChartArea: false },
        ticks: { color: colors.textSecondary, callback: (v: any) => formatPercent(v, CHART_DECIMALS.pctTick) },
        title: { display: isExpanded, text: 'Accuracy', color: colors.textSecondary }
      },
      yTTK: {
        type: 'linear' as const,
        position: 'right' as const,
        grid: { drawOnChartArea: false },
        ticks: { color: colors.textSecondary, callback: (v: any) => formatSeconds(v, CHART_DECIMALS.ttkTick) },
        title: { display: isExpanded, text: 'Real Avg TTK', color: colors.textSecondary }
      },
    },
  }), [colors, isExpanded, scoreTrend, onToggleSeries])

  return <Line ref={chartRef as any} data={data as any} options={options as any} plugins={plugins as any} />
}
