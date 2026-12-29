import type { BenchmarkStanding } from '../../lib/benchmarks/standing'
import { rankTextColor } from '../../lib/benchmarks/ui'
import { formatNumber } from '../../lib/utils'

type BenchmarkStandingSummaryProps = {
  standing: BenchmarkStanding
  benchmarkProgress: number
}

/** One line with the overall rank, the energy behind it and what the next rank takes. */
export function BenchmarkStandingSummary({ standing, benchmarkProgress }: BenchmarkStandingSummaryProps) {
  const { label, color, energy, next, supported } = standing
  return (
    <div>
      Overall Rank: <span className="font-medium" style={{ color: rankTextColor(color) }}>{label}</span>
      {!supported && <span className="text-secondary"> (this benchmark’s own rank rules aren’t supported yet)</span>}
      {energy && <> · Energy: <span className="font-medium">{formatNumber(Math.floor(energy.overall))}</span></>}
      {next && (
        <> · <span className="font-medium">{formatNumber(Math.ceil(next.energy))}</span> to <span className="font-medium" style={{ color: rankTextColor(next.rank.color) }}>{next.rank.name}</span></>
      )}
      {' '}· Benchmark Progress: <span className="font-medium">{formatNumber(benchmarkProgress)}</span>
    </div>
  )
}
