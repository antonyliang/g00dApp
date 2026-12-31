import { usePageState } from '../../hooks/usePageState'
import type { MetricsSeries } from '../../lib/analysis/metrics'
import { formatNumber, formatPercent, formatSeconds } from '../../lib/utils'
import { Dropdown } from '../shared/Dropdown'
import { trendSlope, windowDelta } from './metricChange'

type Metric = { key: keyof MetricsSeries; label: string; format: (value: number) => string; lowerIsBetter?: boolean }

const METRICS: readonly Metric[] = [
  { key: 'score', label: 'Score', format: value => formatNumber(value, 0) },
  { key: 'acc', label: 'Accuracy', format: value => formatPercent(value) },
  { key: 'ttk', label: 'Real Avg TTK', format: value => formatSeconds(value), lowerIsBetter: true },
]

const PCT_OPTIONS = [20, 25, 30, 40, 50].map(p => ({ label: `${p}%`, value: String(p) }))

type SummaryStatsProps = MetricsSeries & {
  title?: string
  storageKeyPrefix: string
}

export function SummaryStats({ title = 'Session summary', storageKeyPrefix, ...series }: SummaryStatsProps) {
  const [firstPct, setFirstPct] = usePageState<number>(`${storageKeyPrefix}:firstPct`, 30)
  const [lastPct, setLastPct] = usePageState<number>(`${storageKeyPrefix}:lastPct`, 30)

  return (
    <div className="p-3 rounded border border-primary bg-surface-2">
      <div className="flex items-center justify-between mb-3">
        <div className="text-sm font-medium text-primary">{title}</div>
        <div className="flex items-center gap-2 text-xs text-secondary">
          <span>Compare first</span>
          <Dropdown size="sm" value={String(firstPct)} onChange={v => setFirstPct(Number(v))} options={PCT_OPTIONS} />
          <span>vs last</span>
          <Dropdown size="sm" value={String(lastPct)} onChange={v => setLastPct(Number(v))} options={PCT_OPTIONS} />
        </div>
      </div>
      <div className="flex flex-wrap gap-3">
        {METRICS.map(metric => (
          <Stat key={metric.key} metric={metric} values={series[metric.key]} firstPct={firstPct} lastPct={lastPct} />
        ))}
      </div>
    </div>
  )
}

function Stat({ metric, values, firstPct, lastPct }: { metric: Metric; values: number[]; firstPct: number; lastPct: number }) {
  const delta = windowDelta(values, firstPct, lastPct)
  const rising = (delta || trendSlope(values)) >= 0
  const improving = rising !== !!metric.lowerIsBetter
  const change = `${delta >= 0 ? '+' : ''}${metric.format(delta)}`
  return (
    <div className="flex-1 min-w-[160px] p-3 rounded border border-primary bg-surface-3">
      <div className="text-xs text-secondary">{metric.label}</div>
      <div className="text-lg font-medium text-primary flex items-center gap-2">
        <span>{metric.format(values[0] ?? NaN)}</span>
        <span className="flex items-center gap-1 text-xs" aria-label={`Change vs first: ${change}`}>
          <span className="inline-block align-[-2px] text-[10px] leading-none" style={{ color: `var(${improving ? '--success' : '--error'})` }} aria-hidden>
            {rising ? '▲' : '▼'}
          </span>
          <span className="text-primary">{change}</span>
        </span>
      </div>
    </div>
  )
}
