import type { BenchmarkProgress, TrainingRecord } from '../../types/ipc'
import { rankInputFrom, type RankedBenchmark, type RankInput, type RankScenario } from '../benchmarks/rankInput'
import { regularRank } from '../benchmarks/regularRank'
import { completeRank } from '../benchmarks/standing'
import { achievedRankIndex } from '../benchmarks/ui'
import { normalizeScenarioKey } from '../utils'
import { dateOfDayNumber, dayNumber } from './training'

export interface RankMilestone {
  date: string
  rank: number
  complete: boolean
  seconds: number
}

/** Replay only dated local PBs. The live snapshot supplies thresholds and
 * group membership, never scores. Fractional improvements can change energy
 * even without a scenario promotion. */
export function rankHistory(
  records: TrainingRecord[], progress: BenchmarkProgress, benchmark: RankedBenchmark, difficulty: string,
): RankMilestone[] {
  const targets = new Map<string, RankScenario[]>()
  const live = rankInputFrom(progress, benchmark, difficulty)
  const input: RankInput = {
    ...live,
    groups: live.groups.map(g => ({ ...g, scenarios: g.scenarios.map(s => ({ ...s, score: 0, rank: 0 })) })),
  }
  const scenarios = input.groups.flatMap(g => g.scenarios)
  for (const scenario of scenarios) {
    const key = normalizeScenarioKey(scenario.name)
    targets.set(key, [...(targets.get(key) ?? []), scenario])
  }
  const milestones: RankMilestone[] = []
  for (const record of records) {
    const matches = targets.get(normalizeScenarioKey(record.scenario))
    if (!matches || !(record.score > matches[0].score)) continue
    for (const scenario of matches) {
      scenario.score = record.score
      // achievedRankIndex expects a leading baseline, but never reads it.
      scenario.rank = achievedRankIndex(record.score, [0, ...scenario.thresholds]) + 1
    }

    const completed = completeRank(input)
    const regular = Math.min(input.rankCount, regularRank(input))
    const rank = Math.max(regular, completed)
    const complete = completed >= regular
    const previous = milestones.at(-1)
    // EVXL displays Complete on ties. A direct jump earns only the displayed
    // milestone, with no invented time in intermediate ranks. A new PB can lower
    // the regular rank under aplus-alt, aimbeast-partial and ca-s1. That isn't a
    // milestone, so this history tracks the highest rank reached.
    if (rank > (previous?.rank ?? 0) || (rank === previous?.rank && complete && !previous.complete)) {
      milestones.push({ rank, complete, date: record.date, seconds: record.seconds })
    }
  }
  return milestones
}

/** End-of-day ranks, including progress made before the visible window. */
export function dailyRanks(history: RankMilestone[], start: string, end: string): { date: string; rank: number }[] {
  const first = dayNumber(start)
  let next = 0
  return Array.from({ length: dayNumber(end) - first + 1 }, (_, i) => {
    const date = dateOfDayNumber(first + i)
    while (next < history.length && history[next].date <= date) next++
    const current = history[next - 1]
    return { date, rank: current ? current.rank * 2 - (current.complete ? 0 : 1) : 0 }
  })
}
