import type { BenchmarkProgress, ProgressScenario } from '../../types/ipc'
import { normalizedRankProgress } from './ui'

export type StrengthLevel = 'category' | 'subcategory' | 'scenario'
export type StrengthRow = { label: string; value: number; color: string; rankName: string; score: number }
type StrengthGroup = { label: string; scenarios: ProgressScenario[]; fallback: string }

/** Aggregates the chosen grouping into sorted, chart-ready rows without changing progress. */
export function buildStrengthRows(
  progress: BenchmarkProgress,
  level: StrengthLevel,
  colors: { neutral: string; accent: string },
): StrengthRow[] {
  const categories = progress.categories ?? []
  const groups: StrengthGroup[] = level === 'category'
    ? categories.map(category => ({ label: category.name, scenarios: category.groups.flatMap(group => group.scenarios), fallback: category.color || colors.neutral }))
    : level === 'subcategory'
      ? categories.flatMap(category => category.groups.map(group => ({
        label: group.name ? `${category.name}: ${group.name}` : category.name,
        scenarios: group.scenarios,
        fallback: group.color || category.color || colors.neutral,
      })))
      : categories.flatMap(category => category.groups.flatMap(group => group.scenarios.map(scenario => ({ label: scenario.name, scenarios: [scenario], fallback: colors.accent }))))

  return groups.map(({ label, scenarios, fallback }) => {
    const values = scenarios.map(scenario => normalizedRankProgress(scenario.scenarioRank, scenario.score, scenario.thresholds))
    const scores = scenarios.map(scenario => Number.isFinite(scenario.score) ? scenario.score : 0)
    const average = values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0
    const rankIndex = Math.min((progress.ranks?.length ?? 0) - 1, Math.floor(average * (progress.ranks?.length ?? 0)) - 1)
    const rank = progress.ranks?.[rankIndex]
    return {
      label,
      value: Math.round(average * 100),
      color: rank?.color || fallback,
      rankName: rank?.name || 'Unranked',
      score: scores.length ? scores.reduce((sum, value) => sum + value, 0) / scores.length : 0,
    }
  }).sort((a, b) => b.value - a.value || a.label.localeCompare(b.label))
}
