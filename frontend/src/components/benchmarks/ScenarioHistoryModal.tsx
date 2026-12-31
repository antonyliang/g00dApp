import { useEffect, useState } from 'react'
import { getLastScenarioScores } from '../../lib/internal'
import type { RankDef, ScenarioScore } from '../../types/ipc'
import { Loading } from '../shared/Loading'
import { Modal } from '../shared/Modal'
import { ScenarioHistoryChart } from './ScenarioHistoryChart'

type ScenarioHistoryModalProps = {
  onClose: () => void
  scenarioName: string
  ranks?: RankDef[]
  thresholds?: number[]
}

/** Mount it only while open. */
export function ScenarioHistoryModal({ onClose, scenarioName, ranks, thresholds }: ScenarioHistoryModalProps) {
  const [scores, setScores] = useState<ScenarioScore[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setLoading(true)
    setError(null)
    setScores([])
    getLastScenarioScores(scenarioName)
      .then(setScores)
      .catch(err => setError(err.message || 'Failed to fetch scores'))
      .finally(() => setLoading(false))
  }, [scenarioName])

  return (
    <Modal isOpen onClose={onClose} title={`Last 10 Scores: ${scenarioName}`} width="90%" height="90%">
      <div className="flex-1 min-h-0 p-4"><div className="h-full">
        {loading && <Loading />}
        {error && <div className="text-center text-red-500 py-8">{error}</div>}
        {!loading && !error && scores.length === 0 && (
          <div className="text-center text-secondary py-8">No scores found.</div>
        )}
        {!loading && !error && scores.length > 0 && (
          <ScenarioHistoryChart scores={scores} ranks={ranks} thresholds={thresholds} />
        )}
      </div></div>
    </Modal>
  )
}
