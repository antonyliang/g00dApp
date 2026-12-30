import { getTrainingStats } from '../lib/internal'
import type { TrainingStats } from '../types/ipc'
import { useStatsFolderData } from './useStatsFolderData'

type TrainingStatsState = { stats: TrainingStats | null; error: string | null }

export function useTrainingStats(): TrainingStatsState {
  const { data: stats, error } = useStatsFolderData(getTrainingStats)
  return { stats, error }
}
