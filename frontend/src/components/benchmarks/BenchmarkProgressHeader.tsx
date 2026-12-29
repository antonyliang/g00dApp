import type { BenchmarkColumnFlags } from '../../lib/benchmarks/columns'
import type { RankDef } from '../../types/ipc'
import { BenchmarkHeaderCells } from './BenchmarkHeaderCells'

type BenchmarkProgressHeaderProps = {
  dynamicColumns: string
  scenarioWidth: number
  resetWidth: () => void
  onHandleMouseDown: (e: React.MouseEvent) => void
  columns: BenchmarkColumnFlags
  visibleRanks: RankDef[]
  hasEnergy: boolean
}

export function BenchmarkProgressHeader({
  dynamicColumns,
  scenarioWidth,
  onHandleMouseDown,
  resetWidth,
  columns,
  visibleRanks,
  hasEnergy,
}: BenchmarkProgressHeaderProps) {
  return (
    <div className="sticky top-0">
      <div className="border border-primary rounded bg-surface-3 overflow-hidden">
        <div className="flex">
          {/* These three offsets mirror the category and group label columns the
              rows sit behind, which is why a bare sibling grid cannot line up
              with this header even given an identical track list. */}
          <div className="w-8 px-1 py-2 flex-shrink-0" />
          <div className="flex-1 p-2">
            <div className="flex gap-2">
              <div className="w-6 pr-2 flex-shrink-0" />
              <div className="flex-1">
                <div className="grid gap-1" style={{ gridTemplateColumns: dynamicColumns }}>
                  <BenchmarkHeaderCells
                    columns={columns}
                    visibleRanks={visibleRanks}
                    hasEnergy={hasEnergy}
                    resetWidth={resetWidth}
                    onHandleMouseDown={onHandleMouseDown}
                    scenarioWidth={scenarioWidth}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
