// Which series a metrics line chart shows, as persisted UI state.
//
// Chart.js keeps legend toggles inside the chart instance, so they vanish
// whenever the canvas remounts — leaving the tab, expanding the chart, toggling
// the rank overlay. Holding the hidden labels outside the chart is what lets a
// deselected series stay deselected.

export const SERIES_LABELS = {
  score: 'Score',
  trend: 'Score (trend)',
  acc: 'Accuracy (%)',
  ttk: 'Real Avg TTK (s)',
} as const

/** Hidden until the user asks for it: TTK is noise next to Score and Accuracy for most scenarios. */
export const DEFAULT_HIDDEN_SERIES: readonly string[] = [SERIES_LABELS.ttk]

/** Flips one series between shown and hidden. */
export function toggleSeries(hidden: readonly string[], label: string): string[] {
  return hidden.includes(label) ? hidden.filter(l => l !== label) : [...hidden, label]
}
