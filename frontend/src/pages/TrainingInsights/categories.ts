import { Activity, ArrowLeftRight, Clock3, Crosshair, Gauge, Scale, TrendingDown, TrendingUp, type LucideIcon } from 'lucide-react'
import type { InsightCategory } from '../../lib/analysis/trainingInsights'

export const categories: Record<InsightCategory, { label: string; icon: LucideIcon; color: string }> = {
  underperforming: { label: 'Underperforming', icon: TrendingDown, color: 'text-danger' },
  potential: { label: 'Unrealized potential', icon: TrendingUp, color: 'text-success' },
  inconsistent: { label: 'Widening score spread', icon: Activity, color: 'text-accent-light' },
  breakthrough: { label: 'Approaching a breakthrough', icon: Crosshair, color: 'text-success' },
  consolidate: { label: 'Consolidate improvement', icon: TrendingUp, color: 'text-success' },
  stalled: { label: 'Stalled progress', icon: Gauge, color: 'text-secondary' },
  relative: { label: 'Relative weakness', icon: Scale, color: 'text-accent-light' },
  neglected: { label: 'Neglected weakness', icon: Clock3, color: 'text-secondary' },
  regression: { label: 'Recent regression', icon: TrendingDown, color: 'text-danger' },
  recalibrate: { label: 'Recalibrate', icon: Clock3, color: 'text-accent-light' },
  plateau: { label: 'Plateau', icon: Gauge, color: 'text-secondary' },
  momentum: { label: 'Momentum', icon: TrendingUp, color: 'text-success' },
  consistency: { label: 'Consistency', icon: Activity, color: 'text-accent-light' },
  baseline: { label: 'Establish a baseline', icon: Crosshair, color: 'text-accent-light' },
  imbalance: { label: 'Training imbalance', icon: Scale, color: 'text-secondary' },
  transfer: { label: 'Transfer validation', icon: ArrowLeftRight, color: 'text-success' },
}

export const field = 'min-w-0 rounded-lg border border-primary bg-surface-3 px-2 py-1.5 text-sm text-primary'
