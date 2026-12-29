import type { MetricsSeries } from '../../lib/analysis/metrics';
import { Dropdown } from '../shared/Dropdown';

// The time-window applied to a metrics chart: a count of the most-recent plays
// to show, or 'all'. Shared by the Sessions (Overview + Progress all) and
// Scenarios metrics panels so the control behaves identically everywhere.
export type PlayWindow = 'all' | '20' | '40'

const WINDOW_OPTIONS = [
  { label: 'All', value: 'all' },
  { label: 'Last 20 plays', value: '20' },
  { label: 'Last 40 plays', value: '40' },
]

export function PlayWindowDropdown({ value, onChange }: { value: PlayWindow; onChange: (w: PlayWindow) => void }) {
  return (
    <Dropdown
      size="sm"
      label="Window"
      value={value}
      onChange={(v) => onChange(v as PlayWindow)}
      options={WINDOW_OPTIONS}
    />
  )
}

// Limit a MetricsSeries to the N most-recent plays. The arrays are newest-first,
// so the most-recent N are the leading slice.
export function sliceMetricsWindow(metrics: MetricsSeries, w: PlayWindow): MetricsSeries {
  if (w === 'all') return metrics
  const n = parseInt(w, 10)
  return {
    score: metrics.score.slice(0, n),
    acc: metrics.acc.slice(0, n),
    ttk: metrics.ttk.slice(0, n),
  }
}
