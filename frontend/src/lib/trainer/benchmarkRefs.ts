// Turns the Trainer page's three benchmark payloads — favorites, the benchmark
// catalogue, and progress keyed by difficulty id — into a per-scenario index, so
// a tracked scenario's block can ask "which benchmark rows belong to me?".
//
// Pure and plain-data in both directions: no hooks, no injected callbacks, so the
// whole shape of the merged view is testable without rendering anything.

import { normalizeScenarioKey } from '../utils'
import { resolveVisibleRankIndices, scenarioRanksIn, type RankVisibilitySettings } from '../benchmarks/visibility'
import type {
  Benchmark,
  BenchmarkProgress,
  ProgressGroup,
  ProgressScenario,
  RankDef,
} from '../../types/ipc'

/** One scenario's row within one benchmark difficulty. */
export type BenchmarkRowRef = {
  /** Stable React key. */
  key: string
  /** `normalizeScenarioKey` of the scenario name, for lookups. */
  scenarioKey: string
  /** e.g. "VT S5". */
  benchLabel: string
  difficultyName: string
  /** The benchmark's brand colour, for the label line. */
  color?: string
  scenario: ProgressScenario
  /** The scenario's group, which `BenchmarkScenarioRow` needs for its energy cell. */
  group: ProgressGroup
  ranks: RankDef[]
  /** Shared by every ref of the same benchmark difficulty, so one header serves them all. */
  visibleRankIndices: number[]
}

export type BenchmarkRowIndex = {
  /** Refs by `scenarioKey`, in benchmark order. */
  byScenario: Map<string, BenchmarkRowRef[]>
  /** Every ref, flat, in benchmark order. */
  refs: BenchmarkRowRef[]
}

export type BuildBenchmarkRowIndexArgs = {
  /** Favorited benchmark ids, as `${abbreviation}-${benchmarkName}`. */
  favorites: readonly string[]
  benchmarks: readonly Benchmark[]
  /** Progress by `kovaaksBenchmarkId`. */
  progresses: Readonly<Record<number, BenchmarkProgress>>
  /** Scenarios played in the current session, as `normalizeScenarioKey` keys. */
  playedKeys: ReadonlySet<string>
  visibility: RankVisibilitySettings
}

/**
 * Indexes the scenarios played this session that belong to a favorited benchmark.
 *
 * Rank visibility is resolved per benchmark difficulty against the *filtered*
 * scenario set, so every row of one difficulty shares a rank window — which is
 * what lets a single header line stand above them all.
 */
export function buildBenchmarkRowIndex(args: BuildBenchmarkRowIndexArgs): BenchmarkRowIndex {
  const { favorites, benchmarks, progresses, playedKeys, visibility } = args

  const byId = new Map(benchmarks.map(b => [`${b.abbreviation}-${b.benchmarkName}`, b]))

  const refs = favorites.flatMap(favId => {
    const bench = byId.get(favId)
    if (!bench) return []

    return (bench.difficulties ?? []).flatMap(diff => {
      const progress = diff?.kovaaksBenchmarkId ? progresses[diff.kovaaksBenchmarkId] : undefined
      if (!progress) return []

      const filtered = filterProgressByScenarioKeys(progress, playedKeys)
      const ranks = progress.ranks ?? []
      const visibleRankIndices = resolveVisibleRankIndices(
        ranks.length,
        scenarioRanksIn(filtered),
        visibility,
      )
      const benchLabel = `${bench.abbreviation} ${bench.benchmarkName}`.trim()

      return (filtered.categories ?? []).flatMap(cat =>
        (cat.groups ?? []).flatMap(group =>
          (group.scenarios ?? []).map<BenchmarkRowRef>(scenario => ({
            key: `${favId}:${diff.kovaaksBenchmarkId}:${scenario.name}`,
            scenarioKey: normalizeScenarioKey(scenario.name),
            benchLabel,
            difficultyName: diff.difficultyName ?? '',
            color: bench.color || undefined,
            scenario,
            group,
            ranks,
            visibleRankIndices,
          })),
        ),
      )
    })
  })

  const byScenario = new Map<string, BenchmarkRowRef[]>()
  for (const ref of refs) {
    const bucket = byScenario.get(ref.scenarioKey)
    if (bucket) bucket.push(ref)
    else byScenario.set(ref.scenarioKey, [ref])
  }

  return { byScenario, refs }
}

/**
 * Narrows a benchmark's progress to the named scenarios, dropping groups and
 * categories left empty.
 *
 * Keys are `normalizeScenarioKey`'d on both sides. The benchmark API's scenario
 * names and the ones parsed from local stat filenames can differ by a decorative
 * prefix or casing, so raw comparison silently drops rows that ought to match.
 */
export function filterProgressByScenarioKeys(
  progress: BenchmarkProgress,
  keys: ReadonlySet<string>,
): BenchmarkProgress {
  const categories = (progress.categories ?? [])
    .map(cat => ({
      ...cat,
      groups: (cat.groups ?? [])
        .map(g => ({
          ...g,
          scenarios: (g.scenarios ?? []).filter(s => keys.has(normalizeScenarioKey(s.name))),
        }))
        .filter(g => g.scenarios.length > 0),
    }))
    .filter(cat => cat.groups.length > 0)
  return { ...progress, categories }
}

/** A play reduced to which scenario it was and when: `normalizeScenarioKey` key, epoch ms. */
export type PlayStamp = { key: string, ts: number }

/**
 * The scenarios played at or after `sinceTs`, as `normalizeScenarioKey` keys.
 * `null` means there is nothing to count from, so nothing was played.
 */
export function playedKeysSince(plays: readonly PlayStamp[], sinceTs: number | null): Set<string> {
  if (sinceTs == null) return new Set()
  return new Set(plays.filter(p => p.key && p.ts >= sinceTs).map(p => p.key))
}

/** The refs whose scenario is not one of `keys` — the played-but-untracked remainder. */
export function excludeScenarioKeys(
  refs: readonly BenchmarkRowRef[],
  keys: ReadonlySet<string>,
): BenchmarkRowRef[] {
  return refs.filter(ref => !keys.has(ref.scenarioKey))
}

/** Distinct scenario keys in `refs`, in first-seen order. */
export function scenarioKeysOf(refs: readonly BenchmarkRowRef[]): string[] {
  return Array.from(new Set(refs.map(r => r.scenarioKey)))
}
