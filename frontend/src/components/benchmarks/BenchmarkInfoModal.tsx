import { LayoutDashboard, NotebookPen, Trophy, Zap } from 'lucide-react'
import { Modal } from '../shared/Modal'

type BenchmarkInfoModalProps = {
  isOpen: boolean
  onClose: () => void
}

export function BenchmarkInfoModal({ isOpen, onClose }: BenchmarkInfoModalProps) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Benchmark Tracking Info" width={650} height="auto">
      <div className="p-6 space-y-8 text-sm text-secondary">

        {/* Overview */}
        <div className="space-y-3">
          <h3 className="text-primary font-medium flex items-center gap-2">
            <LayoutDashboard size={16} className="text-accent" />
            Overview
          </h3>
          <p>
            The threshold sets a target for each scenario. Raw targets use a percentage of your personal best. For gauntlets, a 95% threshold allows 5% more time than your fastest run.
          </p>
        </div>

        {/* Progress & Ranks */}
        <div className="space-y-3">
          <h3 className="text-primary font-medium flex items-center gap-2">
            <Trophy size={16} className="text-accent" />
            Progress & Ranks
          </h3>
          <p>
            Each scenario has rank thresholds (e.g., Iron, Bronze, Silver). The progress bars indicate how close you are to achieving the next rank.
          </p>
          <ul className="list-disc list-inside space-y-1 ml-1 text-tertiary">
            <li><span className="text-primary">Filled Bar:</span> Progress towards the next rank threshold.</li>
            <li><span className="text-primary">Color:</span> The rank tier you have achieved.</li>
            <li><span className="text-primary">Score:</span> Your current high score.</li>
          </ul>
        </div>

        {/* Features */}
        <div className="space-y-3">
          <h3 className="text-primary font-medium flex items-center gap-2">
            <Zap size={16} className="text-accent" />
            Tools & Features
          </h3>
          <div className="flex items-start gap-3">
            <div className="p-1.5 rounded bg-surface-3 text-primary shrink-0">
              <NotebookPen size={14} />
            </div>
            <div className="text-xs">
              <span className="text-primary font-medium block mb-0.5">Notes & Sensitivity</span>
              Save strategy notes and specific sensitivity settings for each scenario.
            </div>
          </div>
        </div>

      </div>
    </Modal>
  )
}
