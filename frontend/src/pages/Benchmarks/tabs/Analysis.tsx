import type { ReactNode } from 'react'
import { BenchmarkStrengths } from '../../../components/benchmarks/BenchmarkStrengths'
import { RankDistributionDonut } from '../../../components/benchmarks/RankDistributionDonut'
import { Loading } from '../../../components/shared/Loading'
import { scenariosIn } from '../../../lib/benchmarks/progress'
import { nextMilestone, scenarioStep } from '../../../lib/benchmarks/rankAnalysis'
import type { BenchmarkStanding } from '../../../lib/benchmarks/standing'
import { rankTextColor } from '../../../lib/benchmarks/ui'
import { formatNumber } from '../../../lib/utils'
import type { Benchmark, BenchmarkProgress } from '../../../types/ipc'

type BenchmarksAnalysisTabProps = {
  difficultyControl?: ReactNode
  bench?: Benchmark
  difficultyIndex: number
  loading: boolean
  error: string | null
  progress: BenchmarkProgress | null
  standing: BenchmarkStanding | null
}

export function AnalysisTab({ difficultyControl, bench, difficultyIndex, loading, error, progress, standing }: BenchmarksAnalysisTabProps) {
  if (loading) return <>{difficultyControl}<Loading /></>
  if (error) return <>{difficultyControl}<div className="text-sm text-red-400">{error}</div></>
  if (!bench || !progress || !standing) return <>{difficultyControl}<div className="text-sm text-secondary">No data.</div></>

  const next = nextMilestone(progress, bench.rankCalculation, standing)
  const scenarios = scenariosIn(progress)
  if (!scenarios.length || !progress.ranks?.length) return <>{difficultyControl}<div className="text-sm text-secondary">No ranked scenarios available.</div></>

  return (
    <div className="space-y-3 text-sm">
      <section aria-label="Overall rank" className="bg-surface-2 rounded border border-primary p-4 flex flex-wrap items-center gap-x-8 gap-y-2">
        <div>
          <div className="text-xs text-secondary">{standing.supported ? 'Overall rank' : 'Complete rank only'}</div>
          <strong className="text-lg" style={{ color: rankTextColor(standing.color) }}>{standing.label}</strong>
        </div>
        {next ? (
          <div className="flex-1 min-w-56 space-y-2">
            <div className="flex flex-wrap justify-between gap-2">
              <span>Next rank · <strong style={{ color: rankTextColor(next.rank.color) }}>{next.rank.name}</strong></span>
              <span className="tabular-nums">
                {next.unit === 'energy'
                  ? `${formatNumber(next.value)} / ${formatNumber(next.target)} energy · ${formatNumber(next.target - next.value)} more`
                  : `${next.value} / ${next.target} ${next.unit} at this rank or higher`}
              </span>
            </div>
            <progress aria-label={`${next.rank.name} · ${next.unit}`} value={next.value} max={next.target}
              className="block w-full h-2" style={{ accentColor: next.rank.color }} />
          </div>
        ) : <span className="text-secondary">Highest rank reached</span>}
        <div className="ml-auto">{difficultyControl}</div>
      </section>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <RankDistributionDonut bench={bench} difficultyIndex={difficultyIndex} progress={progress} />
        <BenchmarkStrengths progress={progress} />
      </div>
      <section className="bg-surface-2 rounded border border-primary overflow-auto">
        <table className="w-full text-left tabular-nums">
          <caption className="text-left px-3 py-2 font-medium">Progress by scenario</caption>
          <thead className="text-secondary bg-surface-3">
            <tr>
              <th className="px-3 py-2">Scenario</th>
              <th className="px-3">Current rank</th>
              <th className="px-3">Next rank</th>
              <th className="px-3 text-right">Score / next rank</th>
              <th className="px-3 text-right">Points needed</th>
            </tr>
          </thead>
          <tbody>
            {scenarios.map((scenario, i) => {
              const step = scenarioStep(scenario, progress.ranks)
              return (
                <tr key={i} className="border-t border-primary">
                  <th scope="row" className="font-normal px-3 py-2">{scenario.name}</th>
                  <td className="px-3" style={{ color: rankTextColor(step.current?.color) }}>{step.current?.name ?? 'Unranked'}</td>
                  <td className="px-3">
                    {step.next?.name ?? 'Highest rank'}
                    {step.fraction != null && (
                      <progress aria-label={`${scenario.name} to ${step.next?.name}`} value={step.fraction}
                        className="block w-full h-1.5" style={{ accentColor: step.next?.color }} />
                    )}
                  </td>
                  <td className="px-3 text-right whitespace-nowrap">
                    {formatNumber(scenario.score)}{step.target != null && ` / ${formatNumber(step.target)}`}
                  </td>
                  <td className="px-3 text-right">{formatNumber(step.remaining)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </section>
    </div>
  )
}
