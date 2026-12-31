import type { Benchmark, BenchmarkProgress } from '../../types/ipc'
import { normalizeScenarioKey } from '../utils'
import { scenariosInCategory } from './progress'
import { achievedRankIndex } from './ui'

export type BenchmarkWeakness = {
  opportunity: number
  evidenceQuality: number
  reason: string
  evidence: string
}

export function benchmarkWeaknesses(
  favorites: readonly Benchmark[],
  progresses: Readonly<Record<number, BenchmarkProgress>>,
): ReadonlyMap<string, BenchmarkWeakness> {
  const weaknesses = new Map<string, BenchmarkWeakness>()
  for (const benchmark of favorites) {
    for (const difficulty of benchmark.difficulties ?? []) {
      const progress = progresses[difficulty.kovaaksBenchmarkId]
      if (!progress?.ranks?.length) continue
      const { ranks } = progress
      for (const category of progress.categories ?? []) {
        // Score thresholds differ by scenario. Only earned ranks on this
        // difficulty's ladder are comparable, and repeated entries get one vote.
        const earned = new Map<string, number>()
        for (const scenario of scenariosInCategory(category)) {
          const key = normalizeScenarioKey(scenario.name)
          if (!key || !Number.isFinite(scenario.score) || scenario.score <= 0) continue
          const index = Math.min(ranks.length - 1, achievedRankIndex(scenario.score, scenario.thresholds))
          if (ranks[index]?.name && index > (earned.get(key) ?? -1)) earned.set(key, index)
        }
        if (earned.size < 3) continue

        const sorted = [...earned.values()].sort((a, b) => a - b)
        // Below the upper median of the group means a strict majority of
        // the other scenarios outrank this one, even with tied ranks.
        const typical = sorted[Math.floor(sorted.length / 2)]
        for (const [key, rank] of earned) {
          if (rank >= typical) continue
          const higher = sorted.length - sorted.lastIndexOf(rank) - 1
          const peers = earned.size - 1
          const opportunity = Math.min(1, 0.3 + 0.25 * (typical - rank))
          // Discount the fraction of higher ranks more for small groups.
          const evidenceQuality = higher / (peers + 1)
          const previous = weaknesses.get(key)
          if (previous && previous.opportunity * previous.evidenceQuality >= opportunity * evidenceQuality) continue
          weaknesses.set(key, {
            opportunity, evidenceQuality,
            reason: 'Practice a scenario where your earned rank trails most others in the same benchmark category.',
            evidence: `${benchmark.benchmarkName} · ${difficulty.difficultyName} · ${category.name}\nYou earned ${ranks[rank].name} here and a higher rank in ${higher} of ${peers} other ranked scenarios.`,
          })
        }
      }
    }
  }
  return weaknesses
}
