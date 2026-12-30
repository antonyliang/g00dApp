import { useMemo } from 'react'
import type { RatingHistory } from '../../lib/analysis/aimRating'
import { diamondComparison, MIN_COMPARISONS, REFERENCE_COUNT } from '../../lib/analysis/diamondComparison'
import { formatDate, formatNumber, pluralize } from '../../lib/utils'
import { performancePercent, signed } from './comparison'
import { RankReferences } from './RankReferences'

export function BenchmarkContext({ history }: { history: RatingHistory }) {
  const { matches, index } = useMemo(() => diamondComparison(history.progress), [history])
  const through = history.days.at(-1)?.date
  return (
    <details className="rounded-xl border border-primary bg-surface-2 px-5">
      <summary className="cursor-pointer py-3 font-semibold hover:text-accent-light">
        Benchmark context
        <span className="ml-3 text-xs font-normal text-secondary">
          {index === null ? matches.length + ' of ' + MIN_COMPARISONS + ' matches needed'
            : signed(performancePercent(index - 1000)) + '% vs Diamond personal bests'}
        </span>
      </summary>
      <div className="space-y-3 pb-4">
        <p className="text-secondary">
          Aim Rating measures progress from your own starting point. This separate comparison uses your latest sustained performance{through && ' through ' + formatDate(through)}, regardless of the chart period. It never changes your rating.
        </p>
        <p>
          On the comparison scale, <strong>1,000</strong> means matching the median personal best of Voltaic S5 Diamond players across the scenarios you share.
          {index !== null && <> Your comparison is <strong>{formatNumber(index, 1)}</strong> across {pluralize(matches.length, 'scenario')}.</>}
        </p>
        {index === null
          ? <p className="text-secondary">Qualify in at least {MIN_COMPARISONS} of {REFERENCE_COUNT} reference scenarios from Voltaic S5 Novice or Intermediate and Viscose S2 Easier or Medium to see rank comparisons.</p>
          : <RankReferences rating={index} />}
        <p className="text-xs leading-relaxed text-secondary">
          December 2026 pilot · 99 Diamond players. Each matched scenario counts equally. We compare scores for regular scenarios and speed for timed gauntlets, then take the geometric mean of the ratios. Coverage, practice history and the age of your scores can affect this estimate.
        </p>
        {matches.length > 0 && <details>
          <summary className="cursor-pointer font-medium hover:text-accent-light">Matched scenarios ({matches.length})</summary>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead className="text-xs text-secondary">
                <tr>{['Scenario', 'Last update', 'Your average', 'Median best', 'Players', 'Difference'].map(label =>
                  <th key={label} className="whitespace-nowrap py-2 pl-4 font-medium first:pl-0 first:text-left">{label}</th>)}</tr>
              </thead>
              <tbody>
                {matches.map(row => (
                  <tr key={row.name} className="border-t border-primary">
                    <th scope="row" className="py-2 text-left font-medium">{row.name}<span className="block text-xs text-secondary">{row.benchmark}</span></th>
                    <td className="whitespace-nowrap pl-4">{formatDate(row.date)}</td>
                    {[row.score, row.median].map((score, i) => (
                      <td key={i} className="pl-4">{row.mode === 'decay' ? formatNumber(1000 - score) + 's' : formatNumber(score)}</td>
                    ))}
                    <td className="pl-4">{row.players}</td>
                    <td className="pl-4">{signed(100 * (row.ratio - 1))}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>}
      </div>
    </details>
  )
}
