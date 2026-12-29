import { Fragment } from 'react'
import { G00DAPP_SYMBOL } from '../../assets'
import type { BenchmarkStanding } from '../../lib/benchmarks/standing'
import { cellFill, computeFillColor, gridColsShare } from '../../lib/benchmarks/ui'
import { MISSING_STR } from '../../lib/constants'
import { formatNumber } from '../../lib/utils'
import type { Benchmark, BenchmarkProgress } from '../../types/ipc'
import { BenchmarkStandingSummary } from './BenchmarkStandingSummary'
import { EnergyCell } from './EnergyCell'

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
          Benchmark: <span className="font-medium text-primary">{bench.abbreviation} {bench.benchmarkName}</span> · Difficulty: <span className="font-medium text-primary">{bench.difficulties?.[difficultyIndex]?.difficultyName}</span>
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
        {categories.map(({ name: catName, color: catColor, groups }, ci) => {
          const firstGroup = categories.slice(0, ci).reduce((count, c) => count + c.groups.length, 0)
          const displayCatColor = catColor ? `color-mix(in srgb, ${catColor} 85%, white)` : 'var(--text-primary)'
          return (
            <div key={catName} className="border border-primary rounded bg-surface-3 overflow-hidden mt-3">
              <div className="flex">
                <div className="w-8 px-1 py-2 flex items-center justify-center">
                  <span
                    className="font-bold tracking-wide text-[11px]"
                    style={{
                      color: displayCatColor,
                      textShadow: `0 0 20px ${catColor || 'var(--text-primary)'}`,
                      writingMode: 'vertical-rl',
                      transform: 'rotate(180deg)'
                    }}
                  >
                    {catName}
                  </span>
                </div>
                <div className="flex-1 p-2 space-y-3">
                  {groups.map((g, gi) => {
                    const displaySubColor = g.color ? `color-mix(in srgb, ${g.color} 85%, white)` : 'var(--text-primary)'
                    return (
                      <div key={gi} className="flex gap-1">
                        <div className="w-8 px-1 flex items-center justify-center flex-shrink-0">
                          {g.name ? (
                            <span
                              className="font-bold tracking-wide text-[11px]"
                              style={{
                                color: displaySubColor,
                                textShadow: `0 0 15px ${g.color || 'var(--text-primary)'}`,
                                writingMode: 'vertical-rl',
                                transform: 'rotate(180deg)'
                              }}
                            >
                              {g.name}
                            </span>
                          ) : (
                            <span className="text-[10px] text-secondary" style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}>-</span>
                          )}
                        </div>
                        <div className="flex-1 min-w-0 content-center">
                          <div className="grid gap-1" style={{ gridTemplateColumns: cols }}>
                            {g.scenarios.map((s, si) => {
                              const sName = s.name
                              const maxes = s.thresholds
                              const score = s.score
                              return (
                                <Fragment key={sName}>
                                  <div className="text-[13px] text-primary truncate flex items-center">{sName}</div>
                                  <div className="text-[12px] text-primary flex items-center">{formatNumber(score)}</div>
                                  {rankDefs.map((r, i) => {
                                    const fill = cellFill(i, score, maxes)
                                    const fillColor = computeFillColor(score, maxes, rankDefs)
                                    const value = maxes?.[i + 1]
                                    return (
                                      <div key={r.name + i} className="text-[12px] text-center px-4 rounded relative overflow-hidden flex items-center justify-center bg-surface-2">
                                        <div className="absolute inset-y-0 left-0 rounded-l transition-all duration-150" style={{ width: `${Math.round(fill * 100)}%`, background: fillColor }} />
                                        <span className="relative z-10 w-full h-full py-1 flex items-center justify-center" style={{ background: "radial-gradient(circle, var(--shadow-secondary), rgba(0, 0, 0, 0))" }}>{value != null ? formatNumber(value) : MISSING_STR}</span>
                                      </div>
                                    )
                                  })}
                                  {energy && (
                                    <EnergyCell group={energy.groups[firstGroup + gi]} levels={energy.levels} ranks={rankDefs} scenarioIndex={si} scenarioCount={g.scenarios.length} />
                                  )}
                                </Fragment>
                              )
                            })}
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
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

export default ShareBenchmarkProgress
