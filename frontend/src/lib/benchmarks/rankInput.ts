import type { Benchmark, BenchmarkProgress } from '../../types/ipc'
import { achievedRankIndex } from './ui'

/** Scores in displayed units, with only real rank thresholds (no chart baseline). */
export interface RankScenario {
  name: string
  score: number
  thresholds: number[]
  /** One-based; zero is unranked. */
  rank: number
}

export interface RankInput {
  /** The catalog's rankCalculation. */
  kind: string
  difficulty: string
  rankCount: number
  rankNames?: string[]
  difficulties: { name: string; rankCount: number }[]
  /** categoryIndex tells apart categories that share a name. */
  groups: { category: string; categoryIndex?: number; name: string; scenarios: RankScenario[] }[]
}

/** The energy of one group (EVXL's subcategory). */
export interface GroupEnergy {
  /** Null when the formula doesn't score the group as a whole. */
  total: number | null
  /** Set when the formula scores each scenario, in the group's order. */
  scenarios?: number[]
}

/** How an energy formula scores a benchmark. */
export interface EnergyResult {
  rank: number
  overall: number
  /** The overall energy each rank starts at. */
  levels: number[]
  /** In the order of RankInput.groups. */
  groups: GroupEnergy[]
}

/** The catalog fields that ranks depend on. */
export type RankedBenchmark = Pick<Benchmark, 'rankCalculation' | 'difficulties'>

/** What the rank formulas read from a benchmark's live progress. */
export function rankInputFrom(progress: BenchmarkProgress, benchmark: RankedBenchmark, difficulty: string): RankInput {
  return {
    kind: benchmark.rankCalculation,
    difficulty,
    difficulties: benchmark.difficulties.map(d => ({
      name: d.difficultyName, rankCount: Object.keys(d.rankColors ?? {}).length,
    })),
    rankCount: progress.ranks?.length ?? 0,
    rankNames: progress.ranks?.map(r => r.name),
    groups: (progress.categories ?? []).flatMap((c, categoryIndex) => (c.groups ?? []).map(g => ({
      category: c.name, categoryIndex, name: g.name ?? '',
      scenarios: (g.scenarios ?? []).map(s => ({
        name: s.name, score: s.score, thresholds: (s.thresholds ?? []).slice(1),
        rank: achievedRankIndex(s.score, s.thresholds) + 1,
      })),
    }))),
  }
}

/** EVXL rounds overall energy down to tenths, forgiving floating-point error, so
 * 899.96 falls short of a rank at 900. */
export function floorTenth(value: number): number {
  const nearest = Math.round(value * 10)
  return nearest / 10 - value <= 1e-9 * Math.max(1, Math.abs(value)) ? nearest / 10 : (nearest - 1) / 10
}

/** Zero if any value is zero. */
export function harmonicMean(values: number[]): number {
  return values.length ? values.length / values.reduce((sum, value) => sum + 1 / value, 0) : 0
}

/** How many ranks an overall energy reaches. */
export function rankAt(overall: number, levels: number[]): number {
  return levels.filter(level => overall >= level).length
}
