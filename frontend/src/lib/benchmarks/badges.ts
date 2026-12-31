import type { Benchmark, BenchmarkProgress, RankDef } from '../../types/ipc'
import { normalizeScenarioKey } from '../utils'
import { scenariosIn } from './progress'
import { benchmarkKey } from './selection'
import { achievedRankIndex } from './ui'

type Badge = {
  id: string
  label: string
  title: string
  rank?: RankDef
}

export function benchmarkBadges(
  favorites: readonly Benchmark[],
  progresses: Readonly<Record<number, BenchmarkProgress>>,
): Map<string, Badge[]> {
  const badges = new Map<string, Badge[]>()
  for (const bench of favorites) {
    const id = benchmarkKey(bench)
    const label = bench.benchmarkName.replace(/\bbenchmarks?\b/gi, '').replace(/\s+/g, ' ').trim() || bench.benchmarkName
    const best = new Map<string, Badge>()
    // Catalog difficulties run from easiest to hardest. Rank indices restart
    // on each ladder, so a later earned rank takes precedence over an earlier one.
    for (const difficulty of bench.difficulties ?? []) {
      const progress = progresses[difficulty.kovaaksBenchmarkId]
      if (!progress) continue
      const ranks = progress.ranks ?? []
      const highest = new Map<string, number>()
      for (const scenario of scenariosIn(progress)) {
        const key = normalizeScenarioKey(scenario.name)
        const index = Math.min(ranks.length - 1, achievedRankIndex(scenario.score, scenario.thresholds))
        if (index <= (highest.get(key) ?? -2) || (index < 0 && best.has(key))) continue
        highest.set(key, index)
        best.set(key, { id, label, title: `${bench.benchmarkName} · ${difficulty.difficultyName}`, rank: ranks[index] })
      }
    }
    for (const [key, badge] of best) {
      const group = badges.get(key) ?? []
      group.push(badge)
      badges.set(key, group)
    }
  }
  return badges
}
