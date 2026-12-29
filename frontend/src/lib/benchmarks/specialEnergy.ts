import { harmonicMean, rankAt, type EnergyResult, type RankInput, type RankScenario } from './rankInput'

export const specialEnergyKinds: readonly string[] = [
  'jade-palace', 'generic-energy-top-5', 'generic-energy-best-half',
  'Good-Energy', 'envision-static', 'realm-energy', 'grit-energy', 'ra-s5',
]

type Group = RankInput['groups'][number]

/** EVXL's Jade Palace family truncates energy at all three levels:
 * scenario, subcategory (arithmetic mean), then benchmark (harmonic mean). */
function jadeEnergy({ score, rank, thresholds }: RankScenario, first: number, last: number, over: number): number {
  if (score <= 0 || !thresholds.length) return 0
  if (!rank) return thresholds[0] > 0 ? Math.trunc(score / thresholds[0] * first) : 0
  const low = thresholds[rank - 1]
  if (rank === thresholds.length) {
    const gap = Math.abs(low - (thresholds[rank - 2] ?? 0)) || 1
    return Math.trunc(last + Math.min((score - low) / gap, over) * 100)
  }
  const fraction = (score - low) / (thresholds[rank] - low)
  return Math.trunc(first + (rank - 1) * 100 + fraction * 100)
}

function topCount(kind: string, difficulty: string, count: number): number {
  switch (kind) {
    case 'envision-static':
    case 'jade-palace': return difficulty === 'fundamentals' ? 3 : Math.floor(count / 2)
    case 'generic-energy-best-half': return Math.max(1, Math.floor(count / 2))
    case 'generic-energy-top-5': return 5
    default: return 3
  }
}

function jadeResult(input: RankInput, first: number, levels: number[]): EnergyResult {
  const { kind } = input
  const difficulty = input.difficulty.toLowerCase()
  const last = levels[levels.length - 1]
  const finalRealm = kind === 'realm-energy' && input.difficulties.at(-1)?.name === input.difficulty
  const score = (over: number) => input.groups.map(({ scenarios }) => {
    const top = scenarios.map(s => jadeEnergy(s, first, last, over))
      .sort((a, b) => b - a).slice(0, topCount(kind, difficulty, scenarios.length))
    if (!top.length) return 0
    const average = Math.trunc(top.reduce((a, b) => a + b, 0) / top.length)
    return finalRealm ? Math.min(last, average) : average
  })
  const combine = (energies: number[]) => Math.trunc(harmonicMean(energies.map(energy => energy || 0.1)))

  // Energy past the last rank is limited until the benchmark unlocks it.
  const capped = score(kind === 'grit-energy' || kind === 'envision-static' ? 0 : 1)
  const unlocked = (() => {
    switch (kind) {
      case 'Good-Energy': return difficulty === 'normal'
      case 'grit-energy':
      case 'envision-static': return capped.every(energy => energy >= last)
      case 'realm-energy': return finalRealm || capped.every(energy => energy >= last + 100)
      case 'jade-palace': return difficulty === 'easy' && combine(capped) >= 600
      default: return false
    }
  })()
  const energies = unlocked ? score(Infinity) : capped
  const overall = combine(energies)
  return { rank: rankAt(overall, levels), overall, levels, groups: energies.map(total => ({ total })) }
}

function revosectGroup(group: Group, difficulty: string, first: number, last: number): { total: number; scenarios: number[] } {
  const reactive = group.name.toLowerCase().includes('reactive')
  const energies = group.scenarios.map(({ score, rank, thresholds }) => {
    if (score <= 0 || !thresholds.length) return 0
    if (!rank) {
      const offset = reactive ? (difficulty.toLowerCase() === 'entry' ? 800 : 830) : 0
      const range = thresholds[0] - offset
      if (range <= 0) return 0
      const scale = reactive ? 100 : 1
      const percent = Math.round(Math.max(0, (score - offset) / range) * 100 * scale) / scale
      return Math.round(first * (percent / 100) * 100) / 100
    }
    if (rank === thresholds.length) return last
    const low = thresholds[rank - 1]
    return first + (rank - 1) * 100 + Math.round((score - low) / (thresholds[rank] - low) * 100)
  })
  // Reactive requires a winner from each pair, even when both of the
  // strongest scores belong to the same pair.
  if (reactive) {
    const [a, b, c, d] = energies
    return { total: energies.length === 4 ? Math.round((Math.max(a, b) + Math.max(c, d)) / 2) : 0, scenarios: energies }
  }
  const [best = 0, second = 0] = [...energies].sort((a, b) => b - a)
  return { total: Math.round((best + second) / 2), scenarios: energies }
}

export function specialEnergy(input: RankInput): EnergyResult {
  const index = input.difficulties.findIndex(d => d.name === input.difficulty)
  const preceding = index > 0 && input.kind !== 'envision-static'
    ? input.difficulties.slice(0, index).reduce((sum, d) => sum + d.rankCount, 0) : 0
  const first = (preceding + 1) * 100
  const levels = Array.from({ length: input.rankCount }, (_, i) => first + i * 100)
  if (input.kind !== 'ra-s5') return jadeResult(input, first, levels)

  const groups = input.groups.map(g => revosectGroup(g, input.difficulty, first, levels[levels.length - 1]))
  const overall = Math.round(harmonicMean(groups.map(g => g.total)))
  return { rank: rankAt(overall, levels), overall, levels, groups }
}
