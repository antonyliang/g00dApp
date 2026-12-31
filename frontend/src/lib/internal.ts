import { resolveTheme } from './theme'
import {
  CheckForUpdate as _CheckForUpdate,
  ClearCache as _ClearCache,
  GetAllBenchmarkProgresses as _GetAllBenchmarkProgresses,
  GetBenchmarkCatalogStatus as _GetBenchmarkCatalogStatus,
  GetBenchmarkProgress as _GetBenchmarkProgress,
  GetBenchmarks as _GetBenchmarks,
  GetDefaultSettings as _GetDefaultSettings,
  GetFavoriteBenchmarks as _GetFavoriteBenchmarks,
  GetLastScenarioScores as _GetLastScenarioScores,
  GetRatingRuns as _GetRatingRuns,
  GetRecentScenarios as _GetRecentScenarios,
  GetScenarioHistory as _GetScenarioHistory,
  GetScenarioPlayCounts as _GetScenarioPlayCounts,
  GetSettings as _GetSettings,
  GetTrainingStats as _GetTrainingStats,
  GetVersion as _GetVersion,
  InstallUpdate as _InstallUpdate,
  QuitApp as _QuitApp,
  RefreshAllBenchmarkProgresses as _RefreshAllBenchmarkProgresses,
  ResetBenchmarkCatalog as _ResetBenchmarkCatalog,
  ResetSettings as _ResetSettings,
  SaveScenarioNote as _SaveScenarioNote,
  SetAutostart as _SetAutostart,
  SetFavoriteBenchmarks as _SetFavoriteBenchmarks,
  StartWatcher as _StartWatcher,
  StopWatcher as _StopWatcher,
  SyncBenchmarkCatalog as _SyncBenchmarkCatalog,
  UpdateSettings as _UpdateSettings
} from '../../wailsjs/go/main/App'
import type { RatingRun } from './analysis/aimRating'
import type { Benchmark, BenchmarkProgress, BulkBenchmarkProgress, CatalogStatus, CatalogSyncResult, ScenarioRecord, ScenarioScore, Settings, TrainingStats } from '../types/ipc'

// Typed wrappers around Wails-generated bindings with normalized results

export async function setAutostart(enabled: boolean): Promise<void> {
  await _SetAutostart(enabled)
}

export async function quitApp(): Promise<void> {
  await _QuitApp()
}

export async function startWatcher(path = ''): Promise<void> {
  await _StartWatcher(path)
}

export async function stopWatcher(): Promise<void> {
  await _StopWatcher()
}

export async function getRecentScenarios(limit = 0): Promise<ScenarioRecord[]> {
  const res = await _GetRecentScenarios(limit)
  return (Array.isArray(res) ? res : []) as unknown as ScenarioRecord[]
}

export async function getScenarioHistory(scenarioName: string): Promise<ScenarioRecord[]> {
  const res = await _GetScenarioHistory(scenarioName)
  return (Array.isArray(res) ? res : []) as unknown as ScenarioRecord[]
}

export async function getScenarioPlayCounts(): Promise<Record<string, number>> {
  const res = await _GetScenarioPlayCounts()
  return (res ?? {}) as Record<string, number>
}

export async function getRatingRuns(): Promise<RatingRun[]> {
  return (await _GetRatingRuns()) ?? []
}

// Slow the first time only: it reads every stats file, then caches the summaries.
export async function getTrainingStats(): Promise<TrainingStats> {
  const res = await _GetTrainingStats()
  return { records: res?.records ?? [], scenarios: res?.scenarios ?? [], days: res?.days ?? [], skippedFiles: res?.skippedFiles ?? 0 }
}

export async function getLastScenarioScores(scenarioName: string): Promise<ScenarioScore[]> {
  const res = await _GetLastScenarioScores(scenarioName)
  return (Array.isArray(res) ? res : []) as unknown as ScenarioScore[]
}

export async function getSettings(): Promise<Settings> {
  const s = await _GetSettings()
  return { ...(s as unknown as Settings), theme: resolveTheme(s.theme) }
}

export async function getDefaultSettings(): Promise<Settings> {
  const s = await _GetDefaultSettings()
  return s as unknown as Settings
}

export async function updateSettings(payload: Settings): Promise<void> {
  await _UpdateSettings(payload as any)
}

export async function resetSettings(config: boolean, favorites: boolean, scenarioNotes: boolean): Promise<void> {
  await _ResetSettings(config, favorites, scenarioNotes)
}

export async function saveScenarioNote(scenario: string, notes: string, sens: string, formula = ''): Promise<void> {
  await _SaveScenarioNote(scenario, notes, sens, formula)
}

export async function getVersion(): Promise<string> {
  const v = await _GetVersion()
  return String(v || '')
}

export type AppRelease = { version: string; available: boolean; notes: string }

export async function checkForUpdate(): Promise<AppRelease> {
  return _CheckForUpdate()
}

export async function installUpdate(version: string): Promise<void> {
  await _InstallUpdate(version)
}

export async function getBenchmarks(): Promise<Benchmark[]> {
  const benchmarks = await _GetBenchmarks()
  if (!Array.isArray(benchmarks)) throw new Error('GetBenchmarks failed')
  return benchmarks as unknown as Benchmark[]
}

export async function getBenchmarkCatalogStatus(): Promise<CatalogStatus> {
  const status = await _GetBenchmarkCatalogStatus()
  return status as unknown as CatalogStatus
}

// Replaces the benchmark catalog with evxl.app's current list. Takes seconds:
// it walks evxl.app's scripts to find the list.
export async function syncBenchmarkCatalog(): Promise<CatalogSyncResult> {
  const res = await _SyncBenchmarkCatalog()
  return {
    added: Array.isArray(res?.added) ? res.added : [],
    changed: Array.isArray(res?.changed) ? res.changed : [],
    removed: Array.isArray(res?.removed) ? res.removed : [],
    count: Number(res?.count ?? 0),
    syncedAt: String(res?.syncedAt ?? ''),
  }
}

export async function resetBenchmarkCatalog(): Promise<void> {
  await _ResetBenchmarkCatalog()
}

export async function getFavoriteBenchmarks(): Promise<string[]> {
  const ids = await _GetFavoriteBenchmarks()
  return Array.isArray(ids) ? ids : []
}

export async function setFavoriteBenchmarks(ids: string[]): Promise<void> {
  await _SetFavoriteBenchmarks(ids)
}

export async function getBenchmarkProgress(benchmarkId: number): Promise<BenchmarkProgress> {
  const data = await _GetBenchmarkProgress(benchmarkId)
  return data as unknown as BenchmarkProgress
}

export async function getAllBenchmarkProgresses(): Promise<BulkBenchmarkProgress> {
  const data = await _GetAllBenchmarkProgresses()
  return { progresses: data?.progresses ?? {}, failures: data?.failures ?? {} } as BulkBenchmarkProgress
}

export async function refreshAllBenchmarkProgresses(): Promise<BulkBenchmarkProgress> {
  const data = await _RefreshAllBenchmarkProgresses()
  return { progresses: data?.progresses ?? {}, failures: data?.failures ?? {} } as BulkBenchmarkProgress
}

export async function clearCache(): Promise<void> {
  await _ClearCache()
}
