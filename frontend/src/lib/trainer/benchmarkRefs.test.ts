import { describe, expect, it } from 'vitest'
import {
  buildBenchmarkRowIndex,
  excludeScenarioKeys,
  filterProgressByScenarioKeys,
  playedKeysSince,
  scenarioKeysOf,
  type BuildBenchmarkRowIndexArgs,
} from './benchmarkRefs'
import { scenarioRanksIn } from '../benchmarks/visibility'
import type { Benchmark, BenchmarkProgress, ProgressScenario } from '../../types/ipc'

const RANKS = [
  { name: 'Iron', color: '#888' },
  { name: 'Bronze', color: '#a70' },
  { name: 'Silver', color: '#ccc' },
  { name: 'Gold', color: '#fc0' },
]

const sc = (name: string, scenarioRank = 0): ProgressScenario =>
  ({ name, score: 100, scenarioRank, thresholds: [10, 20, 30, 40] })

const progress = (scenarios: ProgressScenario[][]): BenchmarkProgress => ({
  overallRank: 0,
  benchmarkProgress: 0,
  ranks: RANKS,
  categories: [{ name: 'Clicking', groups: scenarios.map(s => ({ name: 'g', scenarios: s })) }],
})

const vt: Benchmark = {
  benchmarkName: 'S5', abbreviation: 'VT', color: '#0af',
  rankCalculation: '', spreadsheetURL: '',
  difficulties: [
    { difficultyName: 'Novice', kovaaksBenchmarkId: 1, sharecode: '' },
    { difficultyName: 'Intermediate', kovaaksBenchmarkId: 2, sharecode: '' },
  ],
}

const build = (patch: Partial<BuildBenchmarkRowIndexArgs> = {}) => buildBenchmarkRowIndex({
  benchmarkIds: ['VT-S5'],
  benchmarks: [vt],
  progresses: {
    1: progress([[sc('Pasu Voltaic'), sc('1w4ts')]]),
    2: progress([[sc('Pasu Voltaic')]]),
  },
  scenarioKeys: new Set(['pasu voltaic', '1w4ts']),
  ...patch,
})

describe('buildBenchmarkRowIndex', () => {
  it('emits one ref per scenario per benchmark difficulty', () => {
    const { refs } = build()
    expect(refs.map(r => r.benchmarkId)).toEqual([1, 1, 2])
    expect(refs.map(r => [r.scenario.name, r.difficultyName])).toEqual([
      ['Pasu Voltaic', 'Novice'],
      ['1w4ts', 'Novice'],
      ['Pasu Voltaic', 'Intermediate'],
    ])
  })

  it('keeps the training menu order within each difficulty', () => {
    const { refs } = build({ scenarioKeys: new Set(['1w4ts', 'pasu voltaic']) })
    expect(refs.map(r => [r.benchmarkId, r.scenario.name])).toEqual([
      [1, '1w4ts'], [1, 'Pasu Voltaic'], [2, 'Pasu Voltaic'],
    ])
  })

  it('groups a scenario appearing in several difficulties under one key', () => {
    const { byScenario } = build()
    expect(byScenario.get('pasu voltaic')?.map(r => r.difficultyName))
      .toEqual(['Novice', 'Intermediate'])
    expect(byScenario.get('1w4ts')).toHaveLength(1)
  })

  it('labels each ref with its benchmark and colour', () => {
    const { refs } = build()
    expect(refs[0]).toMatchObject({ benchLabel: 'VT S5', color: '#0af' })
  })

  it('matches a decoratively-prefixed played name to the bare API name', () => {
    // The whole reason both sides normalize: a stat filename "✦ Pasu Voltaic"
    // must find the benchmark's "Pasu Voltaic" row.
    const { refs } = build({ scenarioKeys: new Set(['pasu voltaic']) })
    expect(refs.map(r => r.scenario.name)).toEqual(['Pasu Voltaic', 'Pasu Voltaic'])
  })

  it('leaves out scenarios that were not played this session', () => {
    expect(build({ scenarioKeys: new Set() }).refs).toEqual([])
  })

  it('skips a favorite with no catalogue entry or no progress loaded yet', () => {
    expect(build({ benchmarkIds: ['Nope-Missing'] }).refs).toEqual([])
    expect(build({ progresses: {} }).refs).toEqual([])
  })

  it('shares one rank window across every row of a difficulty', () => {
    // A single header line stands above the rows of one difficulty, so they have
    // to agree on which rank columns are showing.
    const { byScenario } = build({
      progresses: { 1: progress([[sc('Pasu Voltaic', 2), sc('1w4ts', 3)]]) },
    })
    const novice = [
      ...byScenario.get('pasu voltaic')!,
      ...byScenario.get('1w4ts')!,
    ]
    expect(novice[0].filteredProgress).toBe(novice[1].filteredProgress)
    expect(scenarioRanksIn(novice[0].filteredProgress)).toEqual([2, 3])
  })

  it('resolves the rank window against the played scenarios, not the whole benchmark', () => {
    // Only the rank-3 scenario was played, so its cleared columns can auto-hide
    // even though an unplayed rank-0 scenario would have held them open.
    const both = progress([[sc('Pasu Voltaic', 3), sc('1w4ts', 0)]])
    const { refs } = buildBenchmarkRowIndex({
      benchmarkIds: ['VT-S5'],
      benchmarks: [{ ...vt, difficulties: [vt.difficulties[0]] }],
      progresses: { 1: both },
      scenarioKeys: new Set(['pasu voltaic']),
    })
    expect(scenarioRanksIn(refs[0].filteredProgress)).toEqual([3])
  })

  it('carries the scenario group through, for the row that needs it', () => {
    expect(build().refs[0].group.scenarios).toHaveLength(2)
  })

  it('gives every ref a distinct key', () => {
    const keys = build().refs.map(r => r.key)
    expect(new Set(keys).size).toBe(keys.length)
  })
})

describe('filterProgressByScenarioKeys', () => {
  it('drops groups and categories left empty', () => {
    const p: BenchmarkProgress = {
      ...progress([]),
      categories: [
        { name: 'Clicking', groups: [{ scenarios: [sc('Keep')] }, { scenarios: [sc('Drop')] }] },
        { name: 'Tracking', groups: [{ scenarios: [sc('Drop')] }] },
      ],
    }
    const out = filterProgressByScenarioKeys(p, new Set(['keep']))
    expect(out.categories).toHaveLength(1)
    expect(out.categories[0].groups).toHaveLength(1)
    expect(out.categories[0].groups[0].scenarios.map(s => s.name)).toEqual(['Keep'])
  })

  it('keeps the benchmark metadata alongside the narrowed categories', () => {
    const out = filterProgressByScenarioKeys(progress([[sc('A')]]), new Set(['a']))
    expect(out.ranks).toBe(RANKS)
  })

  it('does not mutate the progress it is given', () => {
    const p = progress([[sc('A'), sc('B')]])
    filterProgressByScenarioKeys(p, new Set(['a']))
    expect(p.categories[0].groups[0].scenarios).toHaveLength(2)
  })

  it('yields no categories when nothing matches', () => {
    expect(filterProgressByScenarioKeys(progress([[sc('A')]]), new Set()).categories).toEqual([])
  })
})

describe('excludeScenarioKeys / scenarioKeysOf', () => {
  it('keeps only the refs for scenarios that are not tracked', () => {
    const { refs } = build()
    const out = excludeScenarioKeys(refs, new Set(['pasu voltaic']))
    expect(out.map(r => r.scenario.name)).toEqual(['1w4ts'])
  })

  it('keeps everything for an empty exclusion set', () => {
    const { refs } = build()
    expect(excludeScenarioKeys(refs, new Set())).toEqual(refs)
  })

  it('lists distinct scenario keys in first-seen order', () => {
    expect(scenarioKeysOf(build().refs)).toEqual(['pasu voltaic', '1w4ts'])
  })
})

describe('playedKeysSince', () => {
  const plays = [
    { key: 'a', ts: 100 },
    { key: 'b', ts: 200 },
    { key: 'a', ts: 300 },
    { key: '', ts: 400 },
  ]

  it('collects each scenario played at or after the cutoff once', () => {
    expect([...playedKeysSince(plays, 200)].sort()).toEqual(['a', 'b'])
  })

  it('drops scenarios whose plays all predate the cutoff', () => {
    expect([...playedKeysSince(plays, 250)]).toEqual(['a'])
  })

  it('skips plays with no scenario name', () => {
    expect(playedKeysSince(plays, 350).size).toBe(0)
  })

  it('counts nothing without a cutoff', () => {
    expect(playedKeysSince(plays, null).size).toBe(0)
  })
})
