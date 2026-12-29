import { floorTenth, harmonicMean, rankAt, type EnergyResult, type GroupEnergy, type RankInput, type RankScenario } from './rankInput'

export const energyKinds: readonly string[] = [
  'vt-energy', 'ca-s1', 'sa-s2', 'mira', 'val-energy',
  'generic-energy', 'generic-energy-alt', 'generic-energy-uncapped',
  'snakbox', 'Avasive-S2', 'm0narcS-Micro', 'mh-precise', 'mh-reactive', 'mh-tracking',
  'avasive', 'mh',
]

type Aggregation = 'best' | 'top-two' | 'group-average' | 'all-harmonic' | 'all-average'
interface Scale {
  levels: number[]
  aggregation: Aggregation
  cap: number
  /** How far a group's best energy can pass the last level. */
  headroom: number
  lowerOffset: number
  skipStrafe: boolean
}

// Voltaic Movement shares ranks between difficulties. Elite starts at
// Grandmaster in S4 and Nova in S5, so difficulty alone isn't sufficient.
function voltaicStart(difficulty: string, names: string[]): number {
  const ranks = names.map(name => name.trim().toLowerCase())
  if (difficulty === 'elite (unofficial)') return ranks[0]?.startsWith('grandmaster') ? 900 : 1000
  for (const order of [
    'iron bronze silver gold platinum diamond jade master grandmaster nova astra celestial',
    'iron bronze silver gold platinum diamond jade swift elusive kinetic celerity hypersonic',
  ]) {
    const ladder = order.split(' ')
    const index = ladder.indexOf(ranks[0])
    if (index >= 0 && ranks.every((name, i) => name === ladder[index + i])) return 100 * (index + 1)
  }
  return difficulty === 'advanced' ? 900 : difficulty === 'intermediate' ? 500 : 100
}

function energyScale(input: RankInput): Scale {
  const { kind, rankCount, difficulties } = input
  const difficulty = input.difficulty.trim().toLowerCase()
  const index = difficulties.findIndex(d => d.name.trim().toLowerCase() === difficulty)
  const prior = difficulties.slice(0, Math.max(0, index)).reduce((sum, d) => sum + d.rankCount, 0)
  const start = (prior + 1) * 100
  const levels = (base: number, step = 100) => Array.from({ length: rankCount }, (_, i) => base + step * i)
  // EVXL caps every Advanced difficulty at 1200 unless its formula sets another
  // cap. That suits Voltaic, but it also holds SuperbAim S2 Advanced to its first
  // regular rank and Static Clicking Suite Advanced to its seventh of nine.
  const best: Scale = {
    levels: levels(start), lowerOffset: 100, aggregation: 'best', skipStrafe: false,
    cap: difficulty === 'advanced' ? 1200 : Infinity, headroom: 100,
  }
  const tier = difficulty === 'hard' ? 900 : difficulty === 'medium' ? 500 : 100
  switch (kind) {
    case 'generic-energy':
      return { ...best, cap: start + rankCount * 100 }
    case 'generic-energy-uncapped':
      return { ...best, headroom: Infinity }
    case 'vt-energy':
      return {
        ...best, levels: levels(voltaicStart(difficulty, input.rankNames ?? [])), skipStrafe: true,
        lowerOffset: difficulty === 'novice' ? 0 : 100,
      }
    case 'ca-s1':
      // cA uses seven energy bands even on Underaim (five named ranks). Longer
      // ladders, like cA Static's unofficial Easy, end just below those bands.
      return {
        ...best, lowerOffset: 50, skipStrafe: true,
        levels: rankCount > 7 ? levels(1500 - 50 * rankCount, 50) : [1500, 1550, 1600, 1650, 1700, 1750, 1800],
      }
    case 'sa-s2':
      return { ...best, levels: levels(1200), lowerOffset: 50, skipStrafe: true }
    case 'mira':
      return { ...best, levels: levels(difficulty === 'easy' ? 100 : 600), lowerOffset: 50 }
    case 'val-energy':
      return { ...best, levels: levels(tier) }
    case 'mh':
      return { ...best, levels: levels(tier), aggregation: 'all-harmonic' }
    case 'avasive':
      return { ...best, aggregation: 'all-harmonic' }
    case 'generic-energy-alt':
      return { ...best, levels: levels(100), aggregation: 'all-average', cap: 100 * rankCount + 50 }
    case 'snakbox': {
      const ranks = difficulty === 'medium' ? [400, 500, 600, 700, 800, 900, 1100] : levels(start)
      return { ...best, levels: ranks, cap: ranks.at(-1) ?? 0, aggregation: 'top-two' }
    }
    case 'm0narcS-Micro':
      return { ...best, cap: start + rankCount * 100, aggregation: 'group-average' }
    case 'Avasive-S2':
    case 'mh-precise':
    case 'mh-reactive':
    case 'mh-tracking': {
      // Adjacent difficulties on these ladders share one boundary rank.
      const base = start - Math.max(0, index) * 100
      return { ...best, levels: levels(base), cap: kind === 'Avasive-S2' ? base + 500 : Infinity, aggregation: 'top-two' }
    }
    default:
      return { ...best, levels: [] }
  }
}

function scenarioEnergy({ score, thresholds, rank }: RankScenario, scale: Scale): number {
  if (!(score > 0) || !thresholds.length || !scale.levels.length) return 0
  const { levels, aggregation, lowerOffset } = scale
  const all = aggregation === 'all-average' || aggregation === 'all-harmonic'
  if (!rank) {
    if (all) return score / (thresholds[0] || 1) * levels[0]
    if (thresholds.length < 2) return 0
    // EVXL extends the first interval down by one score gap, then
    // interpolates from zero to that point for very low scores.
    const boundary = thresholds[0] - (thresholds[1] - thresholds[0])
    const low = levels[0] - lowerOffset
    if (score < boundary) return score / boundary * low
    return low + (score - boundary) / (thresholds[0] - boundary) * lowerOffset
  }

  const from = thresholds[rank - 1]
  const gap = rank === thresholds.length ? Math.abs(from - (thresholds[rank - 2] ?? 0)) : thresholds[rank] - from
  const fraction = (score - from) / (gap || 1)
  const level = levels[rank - 1]
  const step = rank < levels.length ? levels[rank] - level : level - levels[rank - 2] || 100
  // Grouped formulas interpolate from a fractional rank before truncation.
  // Adding and removing the rank isn't redundant: it repeats EVXL's rounding
  // error, which decides which side of a whole energy a score lands on.
  const progress = all ? fraction : rank + fraction - rank
  return level + progress * step
}

function scoreGroups(input: RankInput, scale: Scale): EnergyResult {
  const { levels, aggregation, cap, headroom, skipStrafe } = scale
  const max = levels[levels.length - 1]
  const groups = input.groups.map(({ name, scenarios }): GroupEnergy => {
    if (skipStrafe && name.toLowerCase().includes('strafe')) return { total: null }
    const values = scenarios.map(s => Math.min(cap, scenarioEnergy(s, scale)))
    switch (aggregation) {
      case 'all-average':
      case 'all-harmonic':
        return { total: null, scenarios: values.map(Math.trunc) }
      case 'top-two': {
        const [first = 0, second = 0] = values.sort((a, b) => b - a)
        return { total: (first + second) / 2 }
      }
      case 'group-average':
        return { total: values.reduce((sum, energy) => sum + energy, 0) / (values.length || 1) }
      case 'best': {
        const energy = Math.trunc(Math.max(0, ...values))
        // cA allows two extra intervals before reverting to one.
        if (input.kind === 'ca-s1') return { total: energy >= max + 100 ? max + 50 : energy }
        return { total: Math.min(max + headroom, energy) }
      }
    }
  })
  const energies = groups.flatMap(g => g.scenarios ?? g.total ?? [])
  const overall = floorTenth(aggregation === 'all-average'
    ? energies.reduce((sum, e) => sum + e, 0) / (energies.length || 1)
    : harmonicMean(energies))
  return { rank: Math.min(input.rankCount, rankAt(overall, levels)), overall, levels, groups }
}

/** EVXL energy families use the harmonic mean, except generic-energy-alt, which
 * averages all scenario energies arithmetically. */
export function ladderEnergy(input: RankInput): EnergyResult {
  const scale = energyScale(input)
  const result = scoreGroups(input, scale)
  // Reaching the top Voltaic Advanced rank lifts the cap on every group.
  const unlocked = input.kind === 'vt-energy' && result.rank >= input.rankCount
    && input.difficulty.trim().toLowerCase() === 'advanced'
  return unlocked ? scoreGroups(input, { ...scale, cap: Infinity, headroom: Infinity }) : result
}
