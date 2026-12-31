import { resolveTheme } from './theme'
import {
  GetAllBenchmarkProgresses, GetBenchmarkCatalogStatus, GetBenchmarks, GetFavoriteBenchmarks,
  GetLastScenarioScores, GetRatingRuns, GetRecentScenarios, GetScenarioHistory, GetScenarioPlayCounts,
  GetSettings, GetTrainingStats, SyncBenchmarkCatalog, UpdateSettings,
} from '../../wailsjs/go/main/App'
import { models } from '../../wailsjs/go/models'
import type { RatingRun } from './analysis/aimRating'
import type { Benchmark, BulkBenchmarkProgress, CatalogStatus, CatalogSyncResult, ScenarioRecord, ScenarioScore, Settings, TrainingStats } from '../types/ipc'

export {
  CheckForUpdate as checkForUpdate,
  ClearCache as clearCache,
  GetBenchmarkProgress as getBenchmarkProgress,
  InstallUpdate as installUpdate,
  QuitApp as quitApp,
  ResetBenchmarkCatalog as resetBenchmarkCatalog,
  ResetSettings as resetSettings,
  SaveScenarioNote as saveScenarioNote,
  SetAutostart as setAutostart,
  SetFavoriteBenchmarks as setFavoriteBenchmarks,
} from '../../wailsjs/go/main/App'

// Go sends nil slices and maps as null. These wrappers replace them with empty values.

export async function getRecentScenarios(limit = 0): Promise<ScenarioRecord[]> {
  return (await GetRecentScenarios(limit)) ?? []
}

export async function getScenarioHistory(scenarioName: string): Promise<ScenarioRecord[]> {
  return (await GetScenarioHistory(scenarioName)) ?? []
}

export async function getScenarioPlayCounts(): Promise<Record<string, number>> {
  return (await GetScenarioPlayCounts()) ?? {}
}

export async function getRatingRuns(): Promise<RatingRun[]> {
  return (await GetRatingRuns()) ?? []
}

// Slow the first time only: it reads every stats file, then caches the summaries.
export async function getTrainingStats(): Promise<TrainingStats> {
  const { records, scenarios, days, skippedFiles } = await GetTrainingStats()
  return { records: records ?? [], scenarios: scenarios ?? [], days: days ?? [], skippedFiles }
}

export async function getLastScenarioScores(scenarioName: string): Promise<ScenarioScore[]> {
  return (await GetLastScenarioScores(scenarioName)) ?? []
}

export async function getSettings(): Promise<Settings> {
  const settings = await GetSettings()
  return { ...settings, theme: resolveTheme(settings.theme), font: settings.font as Settings['font'] }
}

export async function updateSettings(payload: Settings): Promise<void> {
  await UpdateSettings(models.Settings.createFrom(payload))
}

export async function getBenchmarks(): Promise<Benchmark[]> {
  const benchmarks = await GetBenchmarks()
  if (!Array.isArray(benchmarks)) throw new Error('GetBenchmarks failed')
  return benchmarks
}

export async function getBenchmarkCatalogStatus(): Promise<CatalogStatus> {
  return (await GetBenchmarkCatalogStatus()) as CatalogStatus
}

// Replaces the benchmark catalog with evxl.app's current list. Takes seconds:
// it walks evxl.app's scripts to find the list.
export async function syncBenchmarkCatalog(): Promise<CatalogSyncResult> {
  const result = await SyncBenchmarkCatalog()
  return { ...result, added: result.added ?? [], changed: result.changed ?? [], removed: result.removed ?? [] }
}

export async function getFavoriteBenchmarks(): Promise<string[]> {
  return (await GetFavoriteBenchmarks()) ?? []
}

export async function getAllBenchmarkProgresses(): Promise<BulkBenchmarkProgress> {
  const { progresses, failures } = await GetAllBenchmarkProgresses()
  return { progresses: progresses ?? {}, failures: failures ?? {} }
}
