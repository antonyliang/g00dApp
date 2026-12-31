import type { ReactNode } from 'react'
import { BenchmarkProgress } from "../../../components/benchmarks/BenchmarkProgress";
import { Loading } from "../../../components/shared/Loading";
import { resolveDifficulty } from '../../../lib/benchmarks/selection';
import type { BenchmarkStanding } from '../../../lib/benchmarks/standing';
import type { Benchmark, BenchmarkProgress as BenchProgress } from '../../../types/ipc';

type BenchmarksOverviewTabProps = {
  difficultyControl?: ReactNode
  bench?: Benchmark
  difficultyIndex: number
  loading: boolean
  error: string | null
  progress: BenchProgress | null
  standing: BenchmarkStanding | null
}

export function OverviewTab({ difficultyControl, bench, difficultyIndex, loading, error, progress, standing }: BenchmarksOverviewTabProps) {
  if (loading || error || !progress || !standing || !bench) {
    return (
      <div className="space-y-3">
        {difficultyControl}
        {loading && <Loading />}
        {error && <div className="text-sm text-red-400">{error}</div>}
      </div>
    )
  }

  return (
    <BenchmarkProgress
      difficultyControl={difficultyControl}
      progress={progress}
      standing={standing}
      benchmarkId={resolveDifficulty(bench, difficultyIndex)?.kovaaksBenchmarkId}
    />
  )
}
