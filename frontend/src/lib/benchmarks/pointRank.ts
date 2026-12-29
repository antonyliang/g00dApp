import { floorTenth, harmonicMean, rankAt, type EnergyResult, type RankInput, type RankScenario } from './rankInput'

// EVXL ranks these by the Nth strongest scenario across the entire pool.
// g00dApp always uses the full REVENGE pool, with no custom selection.
const requiredScores: Partial<Record<string, number>> = {
  dojo: 4, dojo2: 3, dojo3: 5, rbe: 9, 'selectable-top-n': 18,
}
export const pointKinds: readonly string[] = [
  ...Object.keys(requiredScores), 'xyz', 'xyz2', 'xyz-smoothness-v2',
]
export const pointEnergyKinds: readonly string[] = ['dm', 'dm-s3', 'mira-apex']

/** Top rank of each difficulty that xyz2 scores. EVXL gives any other none. */
export const xyz2TopRanks: ReadonlyMap<string, number> = new Map([['easy', 12], ['hard', 10]])

export function pointRank(input: RankInput): number {
  const { kind, groups, rankCount } = input
  const ranks = groups.map(group => group.scenarios.map(s => s.rank))
  if (kind === 'xyz') {
    const newcomer = input.difficulty.toLowerCase() === 'newcomer'
    return poolRank(ranks, rankCount, newcomer ? 2 : 4, newcomer ? 2 : 3)
  }
  if (kind === 'xyz2') {
    const top = xyz2TopRanks.get(input.difficulty.trim().toLowerCase())
    if (!top) return 0
    const categories = [...new Set(groups.map(group => group.category))]
    const pools = categories.map(category => ranks.flatMap((scores, i) => groups[i].category === category ? scores : []))
    return poolRank(pools, top, 4, 3)
  }
  if (kind === 'xyz-smoothness-v2') return poolRank([ranks.flat()], rankCount, 9, 6)
  const count = requiredScores[kind]
  return count ? ranks.flat().sort((a, b) => b - a)[count - 1] ?? 0 : 0
}

// XYZ lowers its quota for the very last rank. Every pool must meet the
// same quota, even when some pools already qualify for the last rank.
function poolRank(pools: number[][], top: number, count: number, topCount: number): number {
  const sorted = pools.map(pool => [...pool].sort((a, b) => b - a))
  if (sorted.every(pool => pool[topCount - 1] >= top)) return top
  return Math.min(top - 1, ...sorted.map(pool => pool[count - 1] ?? 0))
}

/** Energy at which each rank starts. */
function pointScale({ kind, difficulty, rankCount }: RankInput): number[] {
  if (kind === 'mira-apex') return Array.from({ length: rankCount }, (_, i) => (i + 1) * 10)
  const name = difficulty.toLowerCase()
  if (kind === 'dm-s3') {
    const level = Number(name.match(/level\s*([1-4])/)?.[1] ?? 1)
    const start = name.includes('boss') ? 1300 : 100 + (level - 1) * 300
    return [start, start + 100, start + 200, 1510]
  }
  const middle = name === 'boss+' || (name === 'boss' && rankCount === 8)
  const start = name === 'boss++' ? 900 : middle ? 500 : 100
  // The last step is worth only ten points.
  return Array.from({ length: rankCount }, (_, i) =>
    i > 0 && i === rankCount - 1 ? start + (i - 1) * 100 + 10 : start + i * 100)
}

function pointEnergy({ score, rank, thresholds }: RankScenario, scale: number[], kind: string): number {
  if (score <= 0 || !thresholds.length) return 0
  if (rank === 0) {
    if (kind === 'dm' || thresholds[0] <= 0) return 0
    return Math.trunc(Math.min(score / thresholds[0], 1) * scale[0])
  }
  const low = thresholds[rank - 1]
  if (rank === thresholds.length) {
    const maximum = scale[scale.length - 1]
    if (kind !== 'dm') return maximum
    const gap = Math.abs(low - (thresholds[rank - 2] ?? 0)) || 1
    return Math.trunc(maximum + (score - low) / gap * 10)
  }
  const fraction = (score - low) / (thresholds[rank] - low)
  return Math.trunc(scale[rank - 1] + fraction * (scale[rank] - scale[rank - 1]))
}

/** The harmonic mean of each group's best scenario. */
export function pointEnergyResult(input: RankInput): EnergyResult {
  const levels = pointScale(input)
  const best = input.groups.map(g => Math.max(0, ...g.scenarios.map(s => pointEnergy(s, levels, input.kind))))
  // MIRA Apex softens a missing group; Deadman's zeroes the whole benchmark.
  const played = best.some(Boolean)
  const overall = floorTenth(harmonicMean(input.kind === 'mira-apex' && played ? best.map(energy => energy || 0.1) : best))
  return { rank: rankAt(overall, levels), overall, levels, groups: best.map(total => ({ total })) }
}
