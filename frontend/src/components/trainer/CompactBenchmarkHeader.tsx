import type { BenchmarkColumnFlags } from '../../lib/benchmarks/columns'
import type { RankDef } from '../../types/ipc'
import { BenchmarkHeaderCells } from '../benchmarks/BenchmarkHeaderCells'

type CompactBenchmarkHeaderProps = {
  template: string
  columns: BenchmarkColumnFlags
  visibleRanks: RankDef[]
}

/**
 * A benchmark table's column labels with none of its chrome — no sticky card, no
 * category or group gutters, no resize handle.
 *
 * Shares its cells with `BenchmarkProgressHeader` so the two cannot fall out of
 * step with the positional row they both label.
 */
export function CompactBenchmarkHeader({
  template,
  columns,
  visibleRanks,
}: CompactBenchmarkHeaderProps) {
  return (
    <div className="grid gap-1" style={{ gridTemplateColumns: template }}>
      <BenchmarkHeaderCells columns={columns} visibleRanks={visibleRanks} hasEnergy={false} />
    </div>
  )
}
