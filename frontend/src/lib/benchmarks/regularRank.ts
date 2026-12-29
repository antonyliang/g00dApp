import { energyKinds, ladderEnergy } from './energyRank'
import { pointEnergyKinds, pointEnergyResult, pointKinds, pointRank, xyz2TopRanks } from './pointRank'
import { rankAt, type EnergyResult, type RankInput, type RankScenario } from './rankInput'
import { specialEnergy, specialEnergyKinds } from './specialEnergy'

// These modules port evxl.app's rank calculator, as read in December 2026. Only
// the formula ID and metadata come from catalog sync; scoring runs locally.
//
// To re-check a formula, search the scripts evxl.app loads for its ID (e.g.
// "xyz-smoothness-v2"). One script maps every ID to its function. File names
// change with each EVXL build. Odd-looking rules here are EVXL's own unless a
// comment says otherwise, so compare with that script before "fixing" one.
//
// To add a formula, add it to `formulas` below, or to the kinds list and switch
// of the module for its family. rankFormulas.test.ts checks the bundled catalog.
// mh-reactive, m0narcS-Micro, envision-static, realm-energy, grit-energy,
// generic-energy-top-5 and generic-energy-best-half are absent from it: they
// come from EVXL's live catalog or its calculator.

/** Ranks by the Nth best scenario across the whole benchmark. */
const quotas: Record<string, number> = { tpt: 5, asb: 8, e1se: 6, hewchy: 12 }
// TSK ranks by the Nth best scenario ("needed"). Some difficulties also give the
// top rank for enough maxed scenarios, or enough scores beyond the last threshold.
const tsk: Record<string, [needed: number, maxed?: number, overMax?: number]> = {
  beginner: [4], main: [8], ultimate: [12, 10, 8], static: [9], strafes: [7],
  "thundah's bouncesphere": [4, 2, 2], 'reactive by slapped': [6, 4, 2],
  'beginner classic': [5], 'main classic': [7], 'extra classic': [9, 4, 3],
}

function nth(ranks: number[], count: number): number {
  return [...ranks].sort((a, b) => b - a)[count - 1] ?? 0
}

/** Rank plus the fraction of the way to the next one, continuing past the last. */
function precise({ score, thresholds, rank }: RankScenario): number {
  if (!rank) return score / (thresholds[0] || 1)
  const low = thresholds[rank - 1]
  const gap = rank < thresholds.length ? thresholds[rank] - low : low - (thresholds[rank - 2] ?? 0)
  return rank + (score - low) / (gap || 1)
}

function mean(values: number[]): number {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0
}

/** Revosect S4 points. Scores below the second threshold fall away 1.5 times
 * as fast as the next step climbs; scores past the last climb 1.5 times slower. */
function revosectScore(s: RankScenario, points: number[]): number {
  const { thresholds, score } = s
  if (thresholds.length !== points.length) return 0
  if (score < thresholds[1]) {
    const fraction = (score - thresholds[1]) / (thresholds[1] - thresholds[0])
    return Math.max(0, Math.ceil(points[1] + fraction * (points[2] - points[1]) * 1.5))
  }
  const last = points.length - 1
  const index = Math.min(s.rank - 1, last)
  const step = index === last ? (points[last] - points[last - 1]) / 1.5 : points[index + 1] - points[index]
  return points[index] + (precise(s) - s.rank) * step
}

/** Mean of the better half of a group. If fewer than half are ranked, the whole
 * group is averaged as if it had twice that half. */
function halfGroupEnergy(scenarios: RankScenario[], start: number): number {
  const energies = scenarios.map(s => {
    if (!s.rank) return 0
    const value = s.rank === s.thresholds.length ? s.rank : precise(s)
    return Math.round((start + (value - 1) * 100) * 100) / 100
  }).sort((a, b) => b - a)
  const needed = Math.ceil(energies.length / 2)
  if (!needed) return 0
  return Math.round(energies[needed - 1] >= start ? mean(energies.slice(0, needed))
    : energies.reduce((sum, value) => sum + value, 0) / (needed * 2))
}

interface Pool {
  input: RankInput
  difficulty: string
  scenarios: RankScenario[]
  ranks: number[]
  /** Groups by category name. */
  categories: RankInput['groups'][]
}

/** The weakest of each group's best rank. */
function basicRank({ groups }: RankInput): number {
  // EVXL keys basic results by category name. In MeowAimerz and GuLuAir (live
  // catalog) several unnamed categories share a key, so only the last contributes.
  const last = new Map(groups.map(g => [g.category, g.categoryIndex]))
  return Math.min(...groups.filter(g => g.categoryIndex === last.get(g.category))
    .map(g => Math.max(0, ...g.scenarios.map(s => s.rank))))
}

function tskRank({ input, difficulty, scenarios, ranks }: Pool): number {
  if (!Object.hasOwn(tsk, difficulty)) return basicRank(input)
  const [needed, maxed, over] = tsk[difficulty]
  const top = scenarios.filter(s => s.rank > 0 && s.rank === s.thresholds.length)
  if (over && top.filter(s => s.score > s.thresholds[s.rank - 1]).length >= over) return input.rankCount
  if (maxed && top.length >= maxed) return Math.max(...top.map(s => s.rank))
  return nth(ranks, needed)
}

function revosectS4Rank({ difficulty, categories }: Pool): number {
  const points = difficulty === 'easy' ? [20, 50, 80, 110, 140, 170] : [200, 235, 270, 320, 360, 400]
  const total = categories.reduce((sum, cat) => sum + cat.flatMap(g => g.scenarios)
    .sort((a, b) => (b.rank ? precise(b) : 0) - (a.rank ? precise(a) : 0))
    .slice(0, 4).reduce((subtotal, s) => subtotal + revosectScore(s, points), 0), 0)
  // Four scenarios in each of three categories make up the total.
  return points.filter(p => total >= p * 12).length
}

function halfGroupResult(input: RankInput): EnergyResult {
  const starts: Record<string, number> = { novice: 100, beginner: 100, easy: 100, intermediate: 100, adv: 200, advanced: 200, hard: 200 }
  const index = input.difficulties.findIndex(d => d.name === input.difficulty)
  const start = starts[input.difficulty.trim().toLowerCase()] ?? Math.max(1, index + 1) * 100
  const levels = Array.from({ length: input.rankCount }, (_, i) => start + i * 100)
  const totals = input.groups.map(g => halfGroupEnergy(g.scenarios, start))
  const categories = categoryNames(input).map(name =>
    Math.round(mean(totals.filter((_, i) => input.groups[i].category === name))))
  const overall = categories.every(Boolean) ? Math.round(mean(categories)) : 0
  return { rank: rankAt(overall, levels), overall, levels, groups: totals.map(total => ({ total })) }
}

function categoryNames({ groups }: RankInput): string[] {
  return [...new Set(groups.map(g => g.category))]
}

/** Mean rank per category, then across categories. The partial variant needs only
 * half the scenarios ranked, so ranking another one can lower the average. */
function aimbeastRank({ input, ranks, categories }: Pool, partial: boolean): number {
  if (ranks.filter(Boolean).length < ranks.length * (partial ? 0.5 : 1)) return 0
  const averages = categories.map(cat => mean(cat.flatMap(g => g.scenarios)
    .filter(s => s.rank).map(s => partial ? precise(s) : s.rank)))
  return Math.min(input.rankCount, Math.floor(mean(averages.filter(Boolean))))
}

const formulas: Record<string, (pool: Pool) => number> = {
  basic: ({ input }) => basicRank(input),
  ...Object.fromEntries(Object.entries(quotas).map(([kind, count]) => [kind, ({ ranks }: Pool) => nth(ranks, count)])),
  'aplus-s1': ({ input, categories }) => Math.max(basicRank(input),
    Math.min(...categories.map(cat => nth(cat.flatMap(g => g.scenarios.map(s => s.rank)), 3)))),
  'aplus-alt': ({ input, scenarios }) => {
    const weight = 100 / scenarios.length
    const points = scenarios.reduce((sum, s) => {
      const value = precise(s)
      // Past the last threshold only the fraction counts, so a scenario's points
      // drop back each time its score gains another whole band.
      return sum + (s.rank ? s.rank + value % 1 : value) * weight
    }, 0)
    return Math.min(input.rankCount, Math.floor(Math.round(points * 100) / 10000))
  },
  'cb-s1': ({ scenarios }) => {
    // Each scenario earns up to 1800 points, 300 a rank, added as percentages.
    const total = scenarios.reduce((sum, s) => sum + Math.min(6, precise(s)) * 300 / 1800 * 100, 0)
    return Math.min(6, Math.floor(total / 300))
  },
  // One score in each of four groups, or two in each of three.
  aoi: ({ input }) => {
    const byGroup = input.groups.map(g => g.scenarios.map(s => s.rank))
    return Math.max(nth(byGroup.map(g => nth(g, 1)), 4), nth(byGroup.map(g => nth(g, 2)), 3))
  },
  '真・葵Aim': ({ difficulty, ranks }) =>
    Number(ranks.length > 0 && (difficulty === '輝' ? ranks.some(Boolean) : ranks.every(Boolean))),
  // The first rank in a scenario is worth two points, each later one another.
  MIYU: ({ ranks }) => {
    const points = ranks.reduce((sum, rank) => sum + (rank ? rank + 1 : 0), 0)
    return [16, 24, 32, 40, 48, 56, 63].filter(t => points >= t).length
  },
  RXZU: ({ difficulty, ranks }) => {
    const points = difficulty === 'easy' ? [200, 300, 400, 500, 600, 700, 800, 900, 1000, 1100, 1200]
      : [400, 500, 600, 700, 800, 850, 900, 950, 1000, 1050, 1100, 1150, 1200]
    const average = mean(ranks.map(rank => points[Math.min(points.length, rank) - 1] ?? 0))
    return points.filter(t => average >= t).length
  },
  tsk: tskRank,
  'ra-s4': revosectS4Rank,
  aimbeast: pool => aimbeastRank(pool, false),
  'aimbeast-partial': pool => aimbeastRank(pool, true),
}

const energyFamilies: { kinds: readonly string[]; score: (input: RankInput) => EnergyResult }[] = [
  { kinds: energyKinds, score: ladderEnergy },
  { kinds: specialEnergyKinds, score: specialEnergy },
  { kinds: pointEnergyKinds, score: pointEnergyResult },
  { kinds: ['33', 'iris'], score: halfGroupResult },
]

/** The energies behind a benchmark's rank, or null if its formula doesn't use energy. */
export function benchmarkEnergy(input: RankInput): EnergyResult | null {
  if (!input.groups.length || !input.rankCount) return null
  return energyFamilies.find(f => f.kinds.includes(input.kind))?.score(input) ?? null
}

/** Whether a benchmark has a regular rank that we can calculate. False for
 * Complete-only benchmarks and for formulas EVXL added after this was written. */
export function hasRegularRank(kind: string, difficulty: string): boolean {
  // EVXL scores only two xyz2 difficulties. SCP: Roleplay has neither.
  if (kind === 'xyz2') return xyz2TopRanks.has(difficulty.trim().toLowerCase())
  return Object.hasOwn(formulas, kind) || pointKinds.includes(kind) || energyFamilies.some(f => f.kinds.includes(kind))
}

/** One-based regular rank. Zero if unranked or if hasRegularRank is false, when
 * a benchmark can still earn Complete. */
export function regularRank(input: RankInput): number {
  const { kind, groups, rankCount } = input
  if (!groups.length || !rankCount) return 0
  const energy = benchmarkEnergy(input)
  if (energy) return energy.rank
  if (pointKinds.includes(kind)) return pointRank(input)
  if (!Object.hasOwn(formulas, kind)) return 0

  const scenarios = groups.flatMap(g => g.scenarios)
  return formulas[kind]({
    input, scenarios,
    difficulty: input.difficulty.trim().toLowerCase(),
    ranks: scenarios.map(s => s.rank),
    categories: categoryNames(input).map(name => groups.filter(g => g.category === name)),
  })
}
