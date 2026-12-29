export interface ScenarioRecord {
  filePath: string
  fileName: string
  stats: Record<string, any>
  events: string[][]
}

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
  dateAdded?: string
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
export interface CatalogSyncResult {
  added: string[]
  changed: string[]
  removed: string[]
  count: number
  syncedAt: string
}

export interface RankDef {
  name: string
  color: string
}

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

import type { Font, Theme } from '../lib/theme'

export interface Settings {
  steamInstallDir?: string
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

export interface ScenarioNote {
  notes: string
  sens: string
  /** Target mode, either raw or decay. */
  formula?: string
}

export interface ScenarioScore {
  score: number
  datePlayed: string
}

/** All-time training volume and scores of one scenario. */
export interface ScenarioTraining {
  name: string
  runs: number
  seconds: number
  /** Absent when no run recorded a score. */
  avgScore?: number
  bestScore?: number
}

/** Training volume of one local calendar day (YYYY-MM-DD). */
export interface TrainingDay {
  date: string
  runs: number
  seconds: number
}

/** A personal best from a local stats file. */
export interface TrainingRecord {
  scenario: string
  date: string
  score: number
  /** Lifetime active playtime through this personal best. */
  seconds: number
}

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
