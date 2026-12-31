import { useCallback, useMemo } from 'react';
import { usePageState } from '../../hooks/usePageState';
import { buildChartSeries } from '../../lib/analysis/metrics';
import { DEFAULT_HIDDEN_SERIES, toggleSeries } from '../../lib/analysis/seriesVisibility';
import type { RankDef } from '../../types/ipc';
import { ChartBox } from '../shared/ChartBox';
import { MetricsLineChart } from './MetricsLineChart';

type SessionMetricsChartProps = {
  metrics: { score: number[]; acc: number[]; ttk: number[] }
  title: string
  info: React.ReactNode
  modalControls?: React.ReactNode
  storageKeyPrefix: string
  // When true, overlay a linear best-fit trend line for the Score series.
  showTrend?: boolean
  // When provided, shade benchmark rank zones + dotted threshold lines on the Score axis.
  scoreRanks?: { ranks: RankDef[]; thresholds: number[] } | null
  // Controls for the chart header (e.g. a benchmark-rank toggle).
  actions?: React.ReactNode
  // Chart box height in px (defaults to ChartBox's default).
  height?: number
}

export function SessionMetricsChart({ metrics, title, info, modalControls, storageKeyPrefix, showTrend, scoreRanks, actions, height }: SessionMetricsChartProps) {
  const series = useMemo(() => buildChartSeries(metrics), [metrics])
  // Persisted, so a series deselected in the legend stays deselected across tabs
  // and restarts.
  const [hiddenSeries, setHiddenSeries] = usePageState<string[]>(
    `${storageKeyPrefix}:hiddenSeries`,
    [...DEFAULT_HIDDEN_SERIES],
  )
  const onToggleSeries = useCallback(
    (label: string) => setHiddenSeries(prev => toggleSeries(prev, label)),
    [setHiddenSeries],
  )

  return (
    <ChartBox
      title={title}
      expandable={true}
      height={height}
      actions={actions}
      modalControls={modalControls}
      info={info}
    >
      <MetricsLineChart {...series} showTrend={showTrend} scoreRanks={scoreRanks} hiddenSeries={hiddenSeries} onToggleSeries={onToggleSeries} />
    </ChartBox>
  )
}
