import { Fragment } from 'react'
import { G00DAPP_SYMBOL } from '../../assets'
import type { BenchmarkStanding } from '../../lib/benchmarks/standing'
import { gridColsShare } from '../../lib/benchmarks/ui'
import { formatNumber } from '../../lib/utils'
import type { Benchmark, BenchmarkProgress } from '../../types/ipc'
import { BenchmarkStandingSummary } from './BenchmarkStandingSummary'
import { EnergyCell } from './EnergyCell'
import { RankCell } from './RankCell'
import { VerticalLabel } from './VerticalLabel'

export type ShareBenchmarkProgressProps = {
  bench: Benchmark
  difficultyIndex: number
  progress: BenchmarkProgress
  standing: BenchmarkStanding
}

// A print/share-friendly card that summarizes BenchmarkProgress without the
// Target or Play columns. Intended to be rendered offscreen
// and converted to an image for sharing.
export function ShareBenchmarkProgress({ bench, difficultyIndex, progress, standing }: ShareBenchmarkProgressProps) {
  const rankDefs = progress?.ranks || []
  const categories = progress?.categories || []

  const { energy } = standing

  const cols = gridColsShare(rankDefs.length) + (energy ? ' 90px' : '')

  return (
    <div className="w-full max-w-[1600px] rounded-lg border border-primary bg-primary text-primary">
      {/* Header / Branding */}
      <div className="px-6 pt-5 pb-3 border-b border-primary">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-h-[32px]">
            <img src={G00DAPP_SYMBOL} alt="g00dApp" className="h-8 w-auto object-contain" />
            <div className="text-lg font-semibold">g00dApp</div>
          </div>
        </div>
        <div className="mt-1 text-sm text-secondary">
          Benchmark: <span className="font-medium text-primary">{bench.benchmarkName}</span> · Difficulty: <span className="font-medium text-primary">{bench.difficulties?.[difficultyIndex]?.difficultyName}</span>
        </div>
        <div className="mt-1 text-sm text-primary">
          <BenchmarkStandingSummary standing={standing} benchmarkProgress={progress.benchmarkProgress} />
        </div>
      </div>

      {/* Body */}
      <div className="px-4 py-4">
        {/* Sticky-style header replicated (no Recom/Play) */}
        <div className="border border-primary rounded bg-surface-3 overflow-hidden">
          <div className="flex gap-2 px-2 py-2">
            {/* Placeholders for category and subcategory label columns */}
            <div className="w-8 flex-shrink-0" />
            <div className="w-8 flex-shrink-0" />
            <div className="flex-1">
              <div className="grid gap-1" style={{ gridTemplateColumns: cols }}>
                <div className="text-[11px] text-secondary uppercase tracking-wide">Scenario</div>
                <div className="text-[11px] text-secondary uppercase tracking-wide">Score</div>
                {rankDefs.map(r => (
                  <div key={r.name} className="text-[11px] uppercase tracking-wide text-center" style={{ color: r.color || 'var(--text-secondary)' }}>{r.name}</div>
                ))}
                {energy && <div className="text-[11px] text-secondary uppercase tracking-wide text-center">Energy</div>}
              </div>
            </div>
          </div>
        </div>

        {/* Category groups */}
        {categories.map((category, ci) => {
          const firstGroup = categories.slice(0, ci).reduce((count, c) => count + c.groups.length, 0)
          return (
            <div key={category.name} className="border border-primary rounded bg-surface-3 overflow-hidden mt-3 flex">
              <div className="w-8 px-1 py-2 flex items-center justify-center">
                <VerticalLabel name={category.name} color={category.color} glow={20} />
              </div>
              <div className="flex-1 p-2 space-y-3">
                {category.groups.map((g, gi) => (
                  <div key={gi} className="flex gap-1">
                    <div className="w-8 px-1 flex items-center justify-center flex-shrink-0">
                      <VerticalLabel name={g.name} color={g.color} glow={15} placeholder="-" />
                    </div>
                    <div className="flex-1 min-w-0 content-center">
                      <div className="grid gap-1" style={{ gridTemplateColumns: cols }}>
                        {g.scenarios.map(({ name, score, thresholds }, si) => (
                          <Fragment key={name}>
                            <div className="text-[13px] text-primary truncate flex items-center">{name}</div>
                            <div className="text-[12px] text-primary flex items-center">{formatNumber(score)}</div>
                            {rankDefs.map((r, i) => (
                              <RankCell key={r.name + i} index={i} score={score} thresholds={thresholds} ranks={rankDefs} />
                            ))}
                            {energy && (
                              <EnergyCell group={energy.groups[firstGroup + gi]} levels={energy.levels} ranks={rankDefs} scenarioIndex={si} scenarioCount={g.scenarios.length} />
                            )}
                          </Fragment>
                        ))}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )
        })}

        {/* Footer note */}
        <div className="mt-4 text-[11px] text-secondary">
          Generated with g00dApp - share your progress
        </div>
      </div>
    </div>
  )
}
