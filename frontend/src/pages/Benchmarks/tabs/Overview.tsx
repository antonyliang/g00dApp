import { BenchmarkProgress } from "../../../components/benchmarks/BenchmarkProgress";
import { Loading } from "../../../components/shared/Loading";
import { resolveDifficulty } from '../../../lib/benchmarks/selection';
import type { BenchmarkStanding } from '../../../lib/benchmarks/standing';
import type { Benchmark, BenchmarkProgress as BenchProgress } from '../../../types/ipc';

type BenchmarksOverviewTabProps = {
  bench?: Benchmark
  difficultyIndex: number
  loading: boolean
  error: string | null
  progress: BenchProgress | null
  standing: BenchmarkStanding | null
}

export function OverviewTab({ bench, difficultyIndex, loading, error, progress, standing }: BenchmarksOverviewTabProps) {
  return (
    <div className="space-y-3">
      {loading && <Loading />}
      {error && <div className="text-sm text-red-400">{error}</div>}
      {progress && standing && bench && !loading && !error && (
        <BenchmarkProgress
          progress={progress}
          standing={standing}
          benchmarkId={resolveDifficulty(bench, difficultyIndex)?.kovaaksBenchmarkId}
        />
      )}
    </div>
  )
}
