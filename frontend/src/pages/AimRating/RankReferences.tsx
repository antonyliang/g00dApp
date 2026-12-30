import { formatNumber } from '../../lib/utils'
import references from './rankReferences.json'

type Sample = typeof references[number]['ranks'][number]

// December 2026 leaderboard pilot. Keep the published order even where the
// medians reverse. Both charts use the same scale for direct comparison.
const ticks = [800, 1000, 1200, 1400]
const axisStart = 600
const axisEnd = 1600

function position(value: number): string {
  return (value - axisStart) / (axisEnd - axisStart) * 100 + '%'
}

function comparison(rating: number, samples: Sample[]): string {
  const nearest = samples.reduce((a, b) =>
    Math.abs(a.median - rating) <= Math.abs(b.median - rating) ? a : b)
  if (rating < Math.min(...samples.map(s => s.q1))) return 'Below sampled ranges'
  if (rating > Math.max(...samples.map(s => s.q3))) return 'Above sampled ranges'
  return nearest.rank + ' (' + formatNumber(nearest.median, 0) + ')'
}

export function RankReferences({ rating }: { rating: number }) {
  const markerVisible = rating >= axisStart && rating <= axisEnd
  return (
    <details className="rounded-xl border border-primary bg-surface-2 px-5">
      <summary className="cursor-pointer py-3 font-semibold hover:text-accent-light">
        Closest benchmark medians
        {references.map(({ benchmark, ranks }) => (
          <span key={benchmark} className="ml-4 inline-block text-xs font-normal text-secondary">
            {benchmark} <b className="ml-1 font-semibold text-primary">{comparison(rating, ranks)}</b>
          </span>
        ))}
      </summary>
      <p className="text-xs leading-relaxed text-secondary">
        Your comparison uses sustained performance. In this December 2026 pilot we compared each rank’s players to Diamond personal bests
        using their own best scores on the other benchmark. Voltaic ranks use Viscose Medium scores and Viscose ranks use Voltaic Intermediate.
        Samples are small and ranges overlap. These comparisons don’t award ranks.
      </p>
      <div className="my-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
        <span className="flex items-center gap-2">
          {markerVisible && <span aria-hidden className="h-4 border-l-2 border-warning" />}
          Your comparison {formatNumber(rating, 1)}{!markerVisible && ' (outside chart)'}
        </span>
        <span className="flex items-center gap-2"><span aria-hidden className="h-1.5 w-5 rounded bg-accent" />Middle 50%</span>
        <span className="flex items-center gap-2"><span aria-hidden className="h-2 w-2 rounded-full bg-[var(--text-primary)]" />Median</span>
      </div>
      <div className="grid gap-6 pb-5 xl:grid-cols-2">
        {references.map(({ benchmark, ranks }) => (
          <section key={benchmark} aria-label={benchmark + ' rank samples'}>
            <h3 className="mb-2 font-semibold">{benchmark}</h3>
            <table className="w-full text-right text-xs tabular-nums">
              <thead className="text-secondary">
                <tr>
                  <th className="w-24 text-left font-medium">Rank</th>
                  <th className="relative hidden h-6 font-normal sm:table-cell">
                    <span className="sr-only">Comparison scale</span>
                    {ticks.map(tick => <span key={tick} aria-hidden className="absolute top-1 -translate-x-1/2" style={{ left: position(tick) }}>{formatNumber(tick)}</span>)}
                  </th>
                  <th className="w-24 font-medium">Middle 50%</th>
                  <th className="w-16 font-medium">Median</th>
                  <th className="w-16 font-medium">Players</th>
                </tr>
              </thead>
              <tbody>
                {ranks.map(({ rank, players, q1, median, q3 }) => (
                  <tr key={rank} className="border-t border-primary">
                    <th scope="row" className="py-1.5 text-left font-medium">{rank}</th>
                    <td aria-hidden className="relative hidden sm:table-cell">
                      {ticks.map(tick => <span key={tick} className="absolute inset-y-0 border-l border-primary" style={{ left: position(tick) }} />)}
                      <span className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded bg-accent" style={{ left: position(q1), right: 'calc(100% - ' + position(q3) + ')' }} />
                      <span className="absolute top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--text-primary)]" style={{ left: position(median) }} />
                      {markerVisible && <span className="absolute inset-y-0 border-l-2 border-warning" style={{ left: position(rating) }} />}
                    </td>
                    <td className="whitespace-nowrap text-secondary">{formatNumber(q1, 0)}–{formatNumber(q3, 0)}</td>
                    <td>{formatNumber(median, 0)}</td>
                    <td className="text-secondary">{players}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ))}
      </div>
    </details>
  )
}
