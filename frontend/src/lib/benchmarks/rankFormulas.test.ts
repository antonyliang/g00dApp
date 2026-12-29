import { describe, expect, it } from 'vitest'
import catalogJson from '../../../../internal/benchmarks/benchmarks_data.json'
import { hasRegularRank, regularRank } from './regularRank'

interface CatalogDifficulty {
  difficultyName: string
  rankColors: object
  categories: { categoryName: string; subcategories: { subcategoryName: string; scenarioCount: number }[] }[]
}
const catalog: { benchmarkName: string; rankCalculation: string; difficulties: CatalogDifficulty[] }[] = catalogJson
const all = catalog.flatMap(benchmark => benchmark.difficulties.map(difficulty => ({ benchmark, difficulty })))
const rankCountOf = (d: CatalogDifficulty) => Object.keys(d.rankColors).length

/** The rank for beating the last threshold of every scenario. */
function bestRank({ benchmark, difficulty }: (typeof all)[number]): number {
  const rankCount = rankCountOf(difficulty)
  const thresholds = Array.from({ length: rankCount }, (_, i) => 1000 + i * 100)
  const scenario = { name: '', thresholds, rank: rankCount, score: 1000 + rankCount * 100 }
  return regularRank({
    kind: benchmark.rankCalculation, difficulty: difficulty.difficultyName, rankCount,
    difficulties: benchmark.difficulties.map(d => ({ name: d.difficultyName, rankCount: rankCountOf(d) })),
    groups: difficulty.categories.flatMap((c, categoryIndex) => c.subcategories.map(s => ({
      category: c.categoryName, categoryIndex, name: s.subcategoryName,
      scenarios: Array(s.scenarioCount).fill(scenario),
    }))),
  })
}

describe('bundled catalog', () => {
  it('has a formula for every benchmark except those EVXL only ranks as Complete', () => {
    const missing = all.filter(({ benchmark, difficulty }) => !hasRegularRank(benchmark.rankCalculation, difficulty.difficultyName))
    expect([...new Set(missing.filter(m => m.benchmark.rankCalculation !== 'complete').map(m => m.benchmark.benchmarkName))])
      .toEqual(['SCP: Roleplay Benchmark'])
  })

  it('awards the top rank for the best scores, except where EVXL caps Advanced energy at 1200', () => {
    const short = all.filter(({ benchmark, difficulty }) => hasRegularRank(benchmark.rankCalculation, difficulty.difficultyName))
      .map(entry => ({ name: `${entry.benchmark.benchmarkName} ${entry.difficulty.difficultyName}`, rank: bestRank(entry), of: rankCountOf(entry.difficulty) }))
      .filter(({ rank, of }) => rank !== of)
    expect(short.sort((a, b) => a.name.localeCompare(b.name))).toEqual([
      { name: 'Static Clicking Suite Advanced', rank: 7, of: 9 },
      { name: 'SuperbAim S2 Advanced', rank: 1, of: 5 },
    ])
  })
})

it('reports no regular rank for Complete-only and unknown formulas', () => {
  expect(['complete', 'future', 'constructor'].map(kind => hasRegularRank(kind, 'Easy'))).toEqual([false, false, false])
  expect(['Easy', ' hard ', 'All'].map(difficulty => hasRegularRank('xyz2', difficulty))).toEqual([true, true, false])
})
