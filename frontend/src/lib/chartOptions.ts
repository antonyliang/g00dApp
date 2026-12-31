import type { ChartTheme } from '../hooks/useChartTheme'

/** Chart.js tooltip colors for the current theme. */
export function tooltipColors(theme: Pick<ChartTheme, 'tooltipBg' | 'textPrimary' | 'textSecondary' | 'tooltipBorder'>) {
  return {
    backgroundColor: theme.tooltipBg,
    titleColor: theme.textPrimary,
    bodyColor: theme.textSecondary,
    borderColor: theme.tooltipBorder,
    borderWidth: 1,
  }
}
