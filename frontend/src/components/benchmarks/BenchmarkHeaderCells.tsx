import { rankTextColor } from '../../lib/benchmarks/ui'
import type { BenchmarkColumnFlags } from '../../lib/benchmarks/columns'
import type { RankDef } from '../../types/ipc'

type BenchmarkHeaderCellsProps = {
  columns: BenchmarkColumnFlags
  visibleRanks: RankDef[]
  hasEnergy: boolean
  /**
   * Drag handle for the scenario column's resizer. Omitted by views that render
   * the table at a fixed width and so have nothing to resize.
   */
  resetWidth?: () => void
  onHandleMouseDown?: (e: React.MouseEvent) => void
  /** Width of the scenario cell, matched to the grid's first track. */
  scenarioWidth?: number
}

/**
 * The header's label cells, emitted bare so they drop into a grid.
 *
 * Positionally parallel to `BenchmarkScenarioRow` and driven by the same
 * `BenchmarkColumnFlags` — that is the whole point of factoring them out. The
 * full table wraps these in a sticky card; the Trainer's compact rows wrap them
 * in a plain grid. Two chromes, one cell order, so the two cannot drift.
 */
export function BenchmarkHeaderCells({
  columns,
  visibleRanks,
  hasEnergy,
  onHandleMouseDown,
  resetWidth,
  scenarioWidth,
}: BenchmarkHeaderCellsProps) {
  const { showTargetCol, showHistoryCol } = columns
  const label = 'text-[11px] text-secondary uppercase tracking-wide'

  return (
    <>
      <div className={`${label} relative select-none`} style={{ width: scenarioWidth }}>
        <span>Scenario</span>
        {onHandleMouseDown && (
          <div
            onMouseDown={onHandleMouseDown}
            onDoubleClick={resetWidth}
            title="Drag to resize, double-click to fit scenario names"
            className="absolute top-0 right-0 h-full w-2 cursor-col-resize group"
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize scenario column"
          >
            <div className="h-full w-px bg-border-secondary group-hover:bg-accent" />
          </div>
        )}
      </div>
      <div className={`${label} text-center`}></div>
      {showTargetCol && (
        <div className={`${label} text-center`} title="Target score">Target</div>
      )}
      {showHistoryCol && <div className={`${label} text-center`}></div>}
      <div className={`${label} text-center`}></div>
      <div className={label}>Plays</div>
      <div className={label}>Score</div>
      {visibleRanks.map(r => (
        <div
          key={r.name}
          className={`text-[11px] font-semibold uppercase tracking-wide text-center ${r.color ? '' : 'text-secondary'}`}
          style={r.color ? { color: rankTextColor(r.color) } : undefined}
        >
          {r.name}
        </div>
      ))}
      {hasEnergy && <div className={`${label} text-center`}>Energy</div>}
    </>
  )
}
