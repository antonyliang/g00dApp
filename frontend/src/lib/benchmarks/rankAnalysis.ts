import type { BenchmarkProgress, ProgressScenario, RankDef } from '../../types/ipc'
import type { BenchmarkStanding } from './standing'
import { achievedRankIndex } from './ui'

/** Count only cleared thresholds, just as the Overview cells do. Index zero is unranked. */
export function rankCounts(scenarios: readonly ProgressScenario[], rankCount: number): number[] {
  const counts = Array<number>(rankCount + 1).fill(0)
  for (const { score, thresholds } of scenarios) {
    counts[Math.min(rankCount, achievedRankIndex(score, thresholds) + 1)]++
  }
  return counts
}

type ScenarioStep = {
  current?: RankDef
  next?: RankDef
  target?: number
  remaining?: number
  fraction?: number
}

/** A first rank starts from zero. The synthetic baseline used in Overview
 * compresses the score range for display, so it isn't an earned milestone. */
export function scenarioStep({ score, thresholds }: ProgressScenario, ranks: RankDef[]): ScenarioStep {
  const index = Math.min(ranks.length - 1, achievedRankIndex(score, thresholds))
  const current = ranks[index]
  const next = ranks[index + 1]
  const start = index < 0 ? 0 : thresholds[index + 1]
  const target = thresholds?.[index + 2]
  if (!next || !Number.isFinite(target) || !Number.isFinite(score) || target <= start) return { current, next }
  return { current, next, target, remaining: target - score, fraction: Math.max(0, (score - start) / (target - start)) }
}

type Milestone = {
  rank: RankDef
  unit: 'energy' | 'groups' | 'scenarios'
  value: number
  target: number
}

/** The next energy level, group requirement, or coverage of the next rank.
 * Coverage isn't a points estimate for benchmarks with custom scoring. */
export function nextMilestone(progress: BenchmarkProgress, kind: string, standing: BenchmarkStanding): Milestone | null {
  const rank = progress.ranks?.[standing.rank]
  const categories = progress.categories ?? []
  const scenarios = categories.flatMap(c => c.groups.flatMap(g => g.scenarios))
  if (!rank || !scenarios.length) return null
  const { energy } = standing
  if (energy && energy.levels[standing.rank] > energy.overall) {
    return { rank, unit: 'energy', value: energy.overall, target: energy.levels[standing.rank] }
  }
  const meets = (s: ProgressScenario) => achievedRankIndex(s.score, s.thresholds) >= standing.rank
  if (kind === 'basic') {
    // basicRank scores only the last category of each name.
    const groups = [...new Map(categories.map(c => [c.name, c.groups])).values()].flat()
    if (groups.length) return { rank, unit: 'groups', value: groups.filter(g => g.scenarios.some(meets)).length, target: groups.length }
  }
  return { rank, unit: 'scenarios', value: scenarios.filter(meets).length, target: scenarios.length }
}
