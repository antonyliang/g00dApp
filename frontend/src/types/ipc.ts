import type { models } from '../../wailsjs/go/models'
import type { Font, Theme } from '../lib/theme'

export type ScenarioRecord = models.ScenarioRecord

export interface BenchmarkDifficulty {
  rankColors?: Record<string, string>
  difficultyName: string
  kovaaksBenchmarkId: number
  sharecode: string
}

export interface Benchmark {
  benchmarkName: string
  rankCalculation: string
  abbreviation: string
  color: string
  spreadsheetURL: string
  difficulties: BenchmarkDifficulty[]
}

/** Which benchmark catalog is in effect: the one built into the app, or one synced from evxl.app. */
export interface CatalogStatus {
  source: 'built-in' | 'evxl'
  /** RFC 3339; empty for the built-in catalog. */
  syncedAt: string
  count: number
}

/** What a sync from evxl.app changed, by benchmarkName. */
export type CatalogSyncResult = models.CatalogSyncResult

export type RankDef = models.RankDef

export interface ProgressScenario {
  name: string
  score: number
  scenarioRank: number
  thresholds: number[]
}

export interface ProgressGroup {
  name?: string
  color?: string
  scenarios: ProgressScenario[]
}

export interface ProgressCategory {
  name: string
  color?: string
  groups: ProgressGroup[]
}

export interface BenchmarkProgress {
  overallRank: number
  benchmarkProgress: number
  ranks: RankDef[]
  categories: ProgressCategory[]
}

export interface Settings {
  steamIdOverride?: string
  statsDir: string
  sessionGapMinutes: number
  theme: Theme
  font: Font
  favoriteBenchmarks?: string[]
  maxExistingOnStart?: number
  autostartEnabled?: boolean
  scenarioNotes?: Record<string, ScenarioNote>
}

export type ScenarioNote = models.ScenarioNote

export type ScenarioScore = models.ScenarioScore

/** All-time training volume and scores of one scenario. */
export type ScenarioTraining = models.ScenarioTraining

/** Training volume of one local calendar day (YYYY-MM-DD). */
export type TrainingDay = models.TrainingDay

/** A personal best from a local stats file. */
export type TrainingRecord = models.TrainingRecord

/** Summary of every run in the stats folder. Days without runs are omitted; the rest are oldest first. */
export interface TrainingStats {
  records: TrainingRecord[]
  scenarios: ScenarioTraining[]
  days: TrainingDay[]
  skippedFiles: number
}

export interface BulkBenchmarkProgress {
  progresses: Record<number, BenchmarkProgress>
  failures: Record<number, string>
}
