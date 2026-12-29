import type { BenchmarkProgress, RankDef } from '../../types/ipc'
import { rankInputFrom, type EnergyResult, type RankedBenchmark, type RankInput } from './rankInput'
import { benchmarkEnergy, hasRegularRank, regularRank } from './regularRank'

/** Where a player stands on a benchmark, as evxl.app shows it. */
export interface BenchmarkStanding {
  /** One-based; zero is unranked. */
  rank: number
  /** Whether every scenario reached the rank, rather than the scoring rules alone. */
  complete: boolean
  label: string
  /** The rank's color, unless unranked. */
  color?: string
  /** Null when the benchmark doesn't rank by energy. */
  energy: EnergyResult | null
  /** The next rank and the energy still missing. Null at the top rank and before
   * the benchmark has any energy. */
  next: { rank: RankDef; energy: number } | null
  /** False when we can't calculate the benchmark's own rank, so only Complete counts. */
  supported: boolean
}

/** EVXL's name for a rank. Ranks like "Trainee-" have no Complete suffix. */
export function rankLabel(name: string, complete: boolean): string {
  return complete && !/(trainee|prodigy)-$/i.test(name.trim()) ? `${name} Complete` : name
}

/** The rank held by every scenario. */
export function completeRank({ groups, rankCount }: RankInput): number {
  const ranks = groups.flatMap(g => g.scenarios.map(s => s.rank))
  return ranks.length ? Math.min(rankCount, ...ranks) : 0
}

// These name a Complete Prismatic "Pinnacle".
const pinnacleKinds: readonly string[] = ['xyz', 'xyz2', 'xyz-smoothness-v2']

export function benchmarkStanding(
  progress: BenchmarkProgress, benchmark: RankedBenchmark, difficulty: string,
): BenchmarkStanding {
  const input = rankInputFrom(progress, benchmark, difficulty)
  const ranks = progress.ranks ?? []
  const completed = completeRank(input)
  const regular = Math.min(input.rankCount, regularRank(input))
  const rank = Math.max(completed, regular)
  // EVXL displays Complete on ties.
  const complete = rank > 0 && completed >= regular
  const current: RankDef | undefined = ranks[rank - 1]
  const pinnacle = complete && rank === input.rankCount && current?.name.trim() === 'Prismatic'
    && pinnacleKinds.includes(input.kind)
  const energy = benchmarkEnergy(input)
  return {
    rank, complete, energy,
    label: !current ? 'Unranked' : pinnacle ? 'Pinnacle' : rankLabel(current.name, complete),
    color: current?.color,
    next: energy && nextRank(energy, rank, ranks),
    supported: input.kind === 'complete' || hasRegularRank(input.kind, difficulty),
  }
}

function nextRank({ overall, levels }: EnergyResult, rank: number, ranks: RankDef[]): BenchmarkStanding['next'] {
  const next: RankDef | undefined = ranks[rank]
  const level: number | undefined = levels[rank]
  if (!next || level === undefined || overall <= 0 || overall >= level) return null
  return { rank: next, energy: level - overall }
}
