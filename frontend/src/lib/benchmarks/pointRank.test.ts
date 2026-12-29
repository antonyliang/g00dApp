import { describe, expect, it } from 'vitest'
import type { RankInput } from './rankInput'
import { regularRank } from './regularRank'

function benchmark(kind: string, scores: number[][], difficulty = 'All', rankCount = 4): RankInput {
  const thresholds = Array.from({ length: rankCount }, (_, index) => (index + 1) * 10)
  return {
    kind, difficulty, rankCount, difficulties: [],
    groups: scores.map((values, i) => ({
      category: String(Math.floor(i / 2)), name: String(i),
      scenarios: values.map((score, j) => ({
        name: i + '-' + j, score, thresholds, rank: thresholds.filter(value => value <= score).length,
      })),
    })),
  }
}

describe('EVXL score quotas', () => {
  it.each([
    ['dojo', 4], ['dojo2', 3], ['dojo3', 5], ['rbe', 9], ['selectable-top-n', 18],
  ] as const)('%s uses the weakest of its top scores', (kind, required) => {
    const best = Array(required - 1).fill(40)
    expect(regularRank(benchmark(kind, [best, [0]]))).toBe(0)
    expect(regularRank(benchmark(kind, [best, [10, 25]]))).toBe(2)
  })

  it('checks XYZ per subcategory, including its reduced Newcomer quota', () => {
    const scores = [[40, 40, 40, 40], [40, 30, 20]]
    expect(regularRank(benchmark('xyz', scores, 'Newcomer'))).toBe(3)
    expect(regularRank(benchmark('xyz', scores, 'Medium'))).toBe(0)
    expect(regularRank(benchmark('xyz', [[40, 40, 40], [40, 40, 40]], 'Medium'))).toBe(4)
  })

  it('uses the three-score exception only if every XYZ2 category qualifies', () => {
    const scores = [[120], [120, 120], [120, 120, 110, 110]]
    expect(regularRank(benchmark('xyz2', scores, 'Easy', 12))).toBe(0)
    expect(regularRank(benchmark('xyz2', [...scores, [120]], 'Easy', 12))).toBe(12)
    expect(regularRank(benchmark('xyz2', [[100, 100], [90, 80], [100, 100, 100, 90]], 'Hard', 10))).toBe(8)
  })

  it('uses nine scores for XYZ Smoothness V2, or six for the top rank', () => {
    const best = Array(5).fill(100)
    expect(regularRank(benchmark('xyz-smoothness-v2', [best, [80, 80, 80, 60]], 'All', 10))).toBe(6)
    expect(regularRank(benchmark('xyz-smoothness-v2', [best, [100]], 'All', 10))).toBe(10)
  })
})

describe('harmonic point ranks', () => {
  it('uses the best per group and credits partial first ranks in MIRA Apex', () => {
    expect(regularRank(benchmark('mira-apex', [[0, 9], [40]]))).toBe(1)
    expect(regularRank(benchmark('mira-apex', [[0], [40]]))).toBe(0)
    expect(regularRank(benchmark('mira-apex', [[15], [30]]))).toBe(2)
  })

  it('extends Deadman scores past the top threshold but excludes unranked scores', () => {
    expect(regularRank(benchmark('dm', [[9], [100]]))).toBe(0)
    expect(regularRank(benchmark('dm', [[30], [40]]))).toBe(3)
    expect(regularRank(benchmark('dm', [[30], [60]]))).toBe(4)
    expect(regularRank(benchmark('dm', [[15], [40]], 'Boss++'))).toBe(2)
  })

  it('uses level-specific energy scales and caps scores for Deadman S3', () => {
    expect(regularRank(benchmark('dm-s3', [[9], [40]], 'Pokeball Level 1'))).toBe(1)
    expect(regularRank(benchmark('dm-s3', [[15], [40]], 'Pokeball Level 3'))).toBe(3)
    expect(regularRank(benchmark('dm-s3', [[15], [40]], 'Boss+'))).toBe(2)
    expect(regularRank(benchmark('dm-s3', [[30], [60]], 'Boss++'))).toBe(3)
  })
})
