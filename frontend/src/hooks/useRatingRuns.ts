import type { RatingRun } from '../lib/analysis/aimRating'
import { getRatingRuns } from '../lib/internal'
import { useStatsFolderData } from './useStatsFolderData'

export function useRatingRuns(): { runs: RatingRun[] | null; error: string | null } {
  const { data: runs, error } = useStatsFolderData(getRatingRuns)
  return { runs, error }
}
