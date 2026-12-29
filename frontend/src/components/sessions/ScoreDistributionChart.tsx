import { useLiveChartPlugins } from '../../hooks/useLiveChartPlugins'
import { useMemo } from 'react';
import { Bar } from 'react-chartjs-2';
import { useChartTheme } from '../../hooks/useChartTheme';
import { usePageState } from '../../hooks/usePageState';
import { useScenarioRankOverlay } from '../../hooks/useScenarioRankOverlay';
import { binBarThickness, computeHistogramEdges, countInto } from '../../lib/analysis/histogram';
import { computeSessionAverages } from '../../lib/analysis/metrics';
import { mean, median, stddev } from '../../lib/analysis/scenario-stats';
import { makeStatLinesPlugin, type StatLine } from '../../lib/analysis/statLines';
import { makeRankZonesPlugin } from '../../lib/benchmarks/rankZones';
import { CHART_DECIMALS } from '../../lib/constants';
import { colorWithAlpha } from '../../lib/theme';
import { formatNumber, getScenarioName } from '../../lib/utils';
import type { Session } from '../../types/domain';
import type { ScenarioRecord } from '../../types/ipc';
import { ChartBox } from '../shared/ChartBox';
import { Toggle } from '../shared/Toggle';
import { PlayWindowDropdown, type PlayWindow } from './playWindow';

const PANEL_HEIGHT = 320
const MAX_BINS = 40

type ScoreDistributionChartProps = {
  scenarioName: string
  /** All runs across all sessions (newest-first). */
  items: ScenarioRecord[]
  /** Provide to enable the per-session average ("sessions") mode. */
  sessions?: Session[]
  mode?: 'scenarios' | 'sessions'
  storageKeyPrefix: string
  /** Controlled play-window, shared with the sibling Historical Performance panel. */
  playWindow?: PlayWindow
  onPlayWindowChange?: (w: PlayWindow) => void
}

/**
 * Histogram of scores for the selected scenario (x = score, y = number of plays
 * at that score). Helps visualise the statistical distribution of results.
 * Mirrors the Historical Performance panel's controls: a play-window selector
 * and an optional benchmark-rank overlay (here drawn as vertical rank zones,
 * since score is on the x-axis). Adds a "Statistics" overlay (median / mean / ±σ
 * reference lines) and a "Compare previous" overlay that bins the immediately
 * preceding window of the same size for side-by-side comparison.
 */
export function ScoreDistributionChart({
  scenarioName,
  items,
  sessions,
  mode = 'scenarios',
  storageKeyPrefix,
  playWindow: playWindowProp,
  onPlayWindowChange,
}: ScoreDistributionChartProps) {
  const colors = useChartTheme()
  const [isExpanded, setIsExpanded] = usePageState<boolean>(`${storageKeyPrefix}:dist:expanded`, false)
  const [showStats, setShowStats] = usePageState<boolean>(`${storageKeyPrefix}:dist:showStats`, false)
  const [showCompare, setShowCompare] = usePageState<boolean>(`${storageKeyPrefix}:dist:showCompare`, false)
  const [localWindow, setLocalWindow] = usePageState<PlayWindow>(`${storageKeyPrefix}:dist:playWindow`, 'all')
  const playWindow = playWindowProp ?? localWindow
  const setPlayWindow = onPlayWindowChange ?? setLocalWindow

  const { showRanks, setShowRanks, scoreRanks, benchName, ranksUnavailable } =
    useScenarioRankOverlay(scenarioName, `${storageKeyPrefix}:dist:showRanks`)

  // Full (newest-first) finite score series for the scenario, before windowing.
  const fullScores = useMemo(() => {
    if (mode === 'sessions' && sessions) return computeSessionAverages(sessions, scenarioName).score
    const out: number[] = []
    for (const it of items) {
      if (getScenarioName(it) !== scenarioName) continue
      const s = Number(it.stats['Score'])
      if (Number.isFinite(s)) out.push(s)
    }
    return out
  }, [mode, sessions, items, scenarioName])

  // Current window (most-recent N) and the equally-sized window immediately
  // before it. With 'All' there is no preceding range, so comparison is off.
  const { currentScores, previousScores, canCompare } = useMemo(() => {
    if (playWindow === 'all') {
      return { currentScores: fullScores, previousScores: [] as number[], canCompare: false }
    }
    const n = parseInt(playWindow, 10)
    return { currentScores: fullScores.slice(0, n), previousScores: fullScores.slice(n, n * 2), canCompare: true }
  }, [fullScores, playWindow])

  const compareRequested = showCompare && canCompare
  const compareActive = compareRequested && previousScores.length > 0

  const { edges, currentCounts, previousCounts, maxCount } = useMemo(() => {
    const rangeScores = compareActive ? [...currentScores, ...previousScores] : currentScores
    const e = computeHistogramEdges(rangeScores, MAX_BINS)
    const cur = countInto(e, currentScores)
    const prev = compareActive ? countInto(e, previousScores) : null
    let max = 0
    for (let i = 0; i < e.bins.length; i++) {
      const p = prev?.[i] ?? 0
      max = Math.max(max, cur[i], p)
    }
    return { edges: e, currentCounts: cur, previousCounts: prev, maxCount: max }
  }, [currentScores, previousScores, compareActive])

  const bins = edges.bins

  const stats = useMemo(() => {
    if (!showStats || currentScores.length === 0) return null
    return { mean: mean(currentScores), median: median(currentScores), std: stddev(currentScores) }
  }, [showStats, currentScores])

  const data = useMemo(() => {
    const barThickness = binBarThickness(bins)
    const datasets: any[] = [
      {
        type: 'bar' as const,
        label: compareActive ? 'Current' : 'Plays',
        data: bins.map((b, i) => ({ x: b.center, y: currentCounts[i] })),
        parsing: false,
        grouped: false,
        backgroundColor: colorWithAlpha(colors.accent, 0.55, 'rgba(56,189,248,0.55)'),
        borderColor: colorWithAlpha(colors.accent, 0.9, 'rgba(56,189,248,0.9)'),
        borderWidth: 1,
        yAxisID: 'y',
        order: 1,
        barThickness,
      },
    ]
    if (compareActive && previousCounts) {
      datasets.push({
        type: 'bar' as const,
        label: 'Previous',
        data: bins.map((b, i) => ({ x: b.center, y: previousCounts[i] })),
        parsing: false,
        grouped: false,
        // Outline-only so it reads as an overlay on top of the filled current bars.
        backgroundColor: 'transparent',
        borderColor: colorWithAlpha(colors.neutral, 0.85, 'rgba(148,163,184,0.85)'),
        borderWidth: 1.5,
        // Draw the full rectangle outline (Chart.js skips the base edge by default).
        borderSkipped: false,
        yAxisID: 'y',
        order: 2,
        barThickness,
      })
    }
    return { datasets }
  }, [bins, currentCounts, previousCounts, compareActive, colors.accent, colors.neutral])

  const overlays = useMemo(() => {
    const list: any[] = []
    if (scoreRanks?.ranks?.length && scoreRanks.thresholds?.length) {
      list.push(makeRankZonesPlugin({
        ranks: scoreRanks.ranks,
        thresholds: scoreRanks.thresholds,
        axis: 'x',
        orientation: 'horizontal',
        zoneAlpha: 0.13,
        thresholdLines: true,
        lineColor: colors.neutral,
      }))
    }
    if (stats) {
      const lines: StatLine[] = [
        { value: stats.median, label: 'Median', color: colors.warning, dash: [5, 4] },
        { value: stats.mean, label: 'Mean', color: colors.success, dash: [5, 4] },
      ]
      if (stats.std > 0) {
        lines.push(
          { value: stats.mean - stats.std, label: '−1σ', color: colors.neutral, dash: [2, 3], alpha: 0.75 },
          { value: stats.mean + stats.std, label: '+1σ', color: colors.neutral, dash: [2, 3], alpha: 0.75 },
          { value: stats.mean - 2 * stats.std, label: '−2σ', color: colors.neutral, dash: [2, 3], alpha: 0.5 },
          { value: stats.mean + 2 * stats.std, label: '+2σ', color: colors.neutral, dash: [2, 3], alpha: 0.5 },
        )
      }
      list.push(makeStatLinesPlugin({ axis: 'x', lines }))
    }
    return list
  }, [scoreRanks, stats, colors.neutral, colors.warning, colors.success])

  const { plugins, chartRef } = useLiveChartPlugins(overlays)

  const options = useMemo(() => ({
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index' as const, intersect: false },
    plugins: {
      legend: { display: compareActive, position: 'top' as const, labels: { color: colors.textPrimary, boxHeight: 8 } },
      tooltip: {
        backgroundColor: colors.tooltipBg,
        titleColor: colors.textPrimary,
        bodyColor: colors.textSecondary,
        borderColor: colors.tooltipBorder,
        borderWidth: 1,
        callbacks: {
          title: (ctxs: any[]) => {
            const b = bins[ctxs[0]?.dataIndex]
            if (!b) return 'Score range'
            return `${formatNumber(b.start, CHART_DECIMALS.numTooltip)}–${formatNumber(b.end, CHART_DECIMALS.numTooltip)}`
          },
          label: (ctx: any) => `${ctx.dataset.label}: ${ctx.parsed.y} ${ctx.parsed.y === 1 ? 'play' : 'plays'}`,
        },
      },
    },
    scales: {
      x: {
        type: 'linear' as const,
        offset: false,
        ticks: { color: colors.textSecondary, callback: (v: any) => formatNumber(Number(v), CHART_DECIMALS.numTick) },
        grid: { color: colors.grid },
        suggestedMin: Number.isFinite(edges.min) ? edges.min : 0,
        suggestedMax: Number.isFinite(edges.max) ? edges.max : 1,
        title: { display: isExpanded, text: 'Score', color: colors.textSecondary },
      },
      y: {
        beginAtZero: true,
        ticks: { color: colors.textSecondary, precision: 0 },
        grid: { color: colors.grid },
        suggestedMax: maxCount > 0 ? Math.ceil(maxCount * 1.15) : undefined,
        title: { display: isExpanded, text: 'Number of plays', color: colors.textSecondary },
      },
    },
  }), [colors, bins, edges.min, edges.max, maxCount, isExpanded, compareActive])

  const compareNoData = compareRequested && !compareActive

  const infoContent = (
    <div>
      <div className="mb-2">
        How your scores for this scenario are distributed: the x-axis is the score and the
        y-axis counts how many plays landed in each score range. Scores are decimal, so similar
        scores are grouped into bins (bin width adapts to the scenario's score range).
      </div>
      <ul className="list-disc pl-5 text-secondary">
        <li>A tall, narrow peak means consistent results; a wide spread means more variance.</li>
        <li>Use "Window" to focus on recent plays (last 20/40) versus all-time.</li>
        <li>"Statistics" overlays dotted reference lines for the median, mean, and ±1σ/±2σ standard deviations of the current window.</li>
        <li>"Compare previous" overlays (as an outline) the equally-sized window of plays immediately before the current one — see whether your distribution is shifting. Unavailable for the "All" window.</li>
        <li>"Benchmark ranks" overlays the open benchmark's rank zones as vertical bands so you can see which ranks your scores fall into.</li>
      </ul>
    </div>
  )

  return (
    <ChartBox
      title="Score Distribution"
      expandable
      isExpanded={isExpanded}
      onExpandChange={setIsExpanded}
      height={PANEL_HEIGHT}
      info={infoContent}
      actions={
        <>
          <Toggle size="sm" label="Statistics" checked={showStats} onChange={setShowStats} />
          <Toggle
            size="sm"
            label="Compare previous"
            checked={showCompare}
            onChange={setShowCompare}
            disabled={!canCompare}
            title={canCompare ? undefined : 'Select a Last 20/40 window to compare with the previous range'}
          />
          <Toggle size="sm" label="Benchmark ranks" checked={showRanks} onChange={setShowRanks} />
          <PlayWindowDropdown value={playWindow} onChange={setPlayWindow} />
        </>
      }
    >
      <div className="h-full">
        {ranksUnavailable && (
          <div className="text-xs text-secondary mb-1">
            {benchName
              ? `"${scenarioName}" isn't part of the currently open benchmark (${benchName}).`
              : 'Open a benchmark on the Benchmarks tab to overlay its rank zones.'}
          </div>
        )}
        {compareNoData && (
          <div className="text-xs text-secondary mb-1">
            Not enough history for a previous {playWindow}-play range to compare against.
          </div>
        )}
        {bins.length === 0 ? (
          <div className="h-full flex items-center justify-center text-sm text-secondary">
            No scores to plot for this scenario.
          </div>
        ) : (
          <Bar ref={chartRef as any} data={data as any} options={options as any} plugins={plugins as any} />
        )}
      </div>
    </ChartBox>
  )
}
