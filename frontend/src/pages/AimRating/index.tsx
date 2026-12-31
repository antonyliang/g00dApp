import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight } from 'lucide-react'
import { useNow } from '../../hooks/useNow'
import { usePageState } from '../../hooks/usePageState'
import { useScenarioModifiers } from '../../hooks/useScenarioModifiers'
import { useRatingRuns } from '../../hooks/useRatingRuns'
import { aimRating, RATING_START_FAMILIES, RATING_WINDOW, type RatingHistory } from '../../lib/analysis/aimRating'
import { localDateKey } from '../../lib/analysis/training'
import { scenariosScenarioPath } from '../../lib/routes'
import { formatDate, formatNumber, pluralize } from '../../lib/utils'
import { compareRating, signed, type Comparison, type Period } from './comparison'
import { RatingChart } from './RatingChart'

const periods = [7, 14, 28, 90, 'all'] as const
const panel = 'rounded-xl border border-primary bg-surface-2'
const tone = (value: number) => value > 0 ? 'text-success' : value < 0 ? 'text-danger' : 'text-secondary'

export function AimRatingPage() {
  const { runs, error } = useRatingRuns()
  const today = localDateKey(useNow())
  const { modifiers } = useScenarioModifiers()
  const history = useMemo(() => runs && aimRating(runs, today, modifiers), [runs, today, modifiers])
  const [period, setPeriod] = usePageState<Period>('period', 14)
  if (error) return <p role="alert" className="p-6 text-center">Couldn’t read your rating history. Check the stats directory in Settings. {error}</p>
  if (!history) return <p role="status" className="p-6 text-center text-secondary">Reading your full training history…</p>
  const comparison = compareRating(history.days, period)
  return (
    <div className="h-full space-y-4 overflow-y-auto pr-1 text-sm">
      {comparison ? (
        <section className={panel} aria-label="Aim Rating history">
          <header className="flex flex-wrap items-center justify-between gap-2 px-5 pt-4">
            <h2 className="text-lg font-semibold">Aim Rating</h2>
            <div role="group" aria-label="Comparison period" className="flex rounded-lg bg-surface p-1">
              {periods.map(p => (
                <button key={p} type="button" aria-pressed={period === p} onClick={() => setPeriod(p)}
                  className="rounded-md px-3 py-1.5 text-xs font-semibold text-secondary hover:text-primary aria-pressed:bg-surface-3 aria-pressed:text-accent-light">
                  {p === 'all' ? 'All time' : p + ' days'}
                </button>
              ))}
            </div>
          </header>
          <div className="grid gap-5 p-5 pt-3 lg:grid-cols-[minmax(0,1fr)_19rem]">
            <div className="min-w-0">
              <div className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <strong className="text-4xl font-semibold tracking-tight">{formatNumber(comparison.last.rating, 1)}</strong>
                <span className={'text-lg font-semibold ' + tone(comparison.points)}>{signed(comparison.points, 1)} pts</span>
                <span className="text-xs text-secondary">{formatDate(comparison.first.date)} – {formatDate(comparison.last.date)}</span>
              </div>
              <div className="relative h-[220px]">
                <RatingChart days={comparison.days} />
              </div>
            </div>
            <Interpretation result={comparison} />
          </div>
          <div className="flex flex-wrap justify-between gap-2 border-t border-primary px-5 py-3 text-xs text-secondary">
            <span>Personal baseline of 1,000 on {formatDate(history.days[0].date)} · {history.qualified} qualified families</span>
            <span>Updates after midnight, local time</span>
          </div>
        </section>
      ) : <Calibration history={history} />}
      {comparison && <Contributions result={comparison} />}
      <RatingGuide />
    </div>
  )
}

function Interpretation({ result }: { result: Comparison }) {
  const { percent, points, days, first, scenarios, improved, previousPoints } = result
  const span = days.length - 1
  return (
    <aside className="space-y-3 rounded-lg bg-surface-3 p-4" aria-live="polite">
      <div>
        <h3 className="font-semibold">What this means</h3>
        <p className={'mt-2 text-3xl font-semibold tracking-tight ' + tone(percent)}>{signed(percent)}%</p>
        <p className="mt-1 text-secondary">Change in measured performance{span > 0 && ' over ' + pluralize(span, 'day')}</p>
      </div>
      {points !== 0 ? <p className="leading-relaxed">
        Across your rated scenarios, that’s equivalent to a typical score moving from <b>1,000</b> to <b>{formatNumber(1000 * (1 + percent / 100))}</b>.
        Individual results vary.
      </p> : <p>{span === 0 ? 'Your baseline is set. Future changes will appear here.' : 'Your overall rating held steady.'}</p>}
      <dl className="space-y-2 border-t border-secondary pt-3 text-xs">
        <div className="flex justify-between"><dt>Starting rating</dt><dd>{formatNumber(first.rating, 1)}</dd></div>
        {previousPoints !== null && <div className="flex justify-between"><dt>Previous {span} days</dt><dd>{signed(previousPoints, 1)} pts</dd></div>}
        <div className="flex justify-between"><dt>Scenarios improved</dt><dd>{scenarios.length ? improved + ' of ' + scenarios.length + ' updated' : 'None updated'}</dd></div>
      </dl>
    </aside>
  )
}

function RatingGuide() {
  return (
    <details className="px-1 pb-3">
      <summary className="w-fit cursor-pointer pb-3 text-xs font-medium text-secondary hover:text-accent-light">How Aim Rating works</summary>
      <div className="grid gap-5 pb-5 text-secondary leading-relaxed md:grid-cols-2">
        <div>
          <h3 className="mb-1 font-semibold text-primary">What does a 40-point gain mean?</h3>
          <p>At any starting rating, +40 points means about 2.81% higher measured performance. A typical score of 100 would become 102.81 if every scenario improved equally. A gain of 1,000 points doubles the index. This tracks your own progress across changing scenarios. It can’t rank you against other players or measure each aiming skill separately.</p>
        </div>
        <div>
          <h3 className="mb-1 font-semibold text-primary">Which runs count?</h3>
          <p>A new scenario takes 40 practice runs. Once its family has 40 plays on completed days, a variant needs only 24 practice runs. Each variant then establishes its own baseline over 40 effective runs. All sensitivities count together. Your rating starts at 1,000 when ten families qualify.</p>
        </div>
        <div>
          <h3 className="mb-1 font-semibold text-primary">How is performance measured?</h3>
          <p>After practice, every run counts. Each scenario gets up to eight runs of weight per day, so 20 runs count as 0.4 each. We average the latest 40 effective runs after trimming the highest and lowest 5% by weight. A run from 30 days ago carries half the weight of a fresh one. Higher scores are better. For timed gauntlets we compare speed, so a shorter completion time is better.</p>
        </div>
        <div>
          <h3 className="mb-1 font-semibold text-primary">How do families affect the total?</h3>
          <p>We compare each variant with its own prior performance. Variants like BeanTS and BeanTS Larger share one family’s influence in proportion to their confidence. The strongest confidence sets the family’s total weight. Adjust grouping under Settings → Aim Rating.</p>
          <p className="mt-2">We average proportional changes on a logarithmic scale. New baselines and unplayed scenarios contribute zero change. After 28 days away, their weight halves every 30 days. Each return run restores five percentage points for future updates, up to full weight. Time off alone never changes your rating.</p>
        </div>
      </div>
    </details>
  )
}

function Calibration({ history }: { history: RatingHistory }) {
  const seen = new Set(history.progress.filter(p => p.qualified).map(p => p.family))
  const pending: RatingHistory['progress'] = []
  for (const entry of history.progress) {
    if (seen.has(entry.family)) continue
    pending.push(entry)
    seen.add(entry.family)
    if (pending.length === 10) break
  }
  return (
    <section className={panel + ' space-y-3 p-5'}>
      <h2 className="text-lg font-semibold">Aim Rating</h2>
      <p className="text-2xl font-semibold">{history.qualified} of {RATING_START_FAMILIES} families qualified</p>
      <p className="text-secondary">Your personal rating starts at 1,000. One variant qualifies a family. Each scenario needs 40 practice runs, or 24 once its family is familiar, then 40 effective runs at up to eight per day. Today’s runs count after midnight.</p>
      {pending.length > 0 && <div>
        <h3 className="mb-2 font-semibold">Closest to qualifying</h3>
        {pending.map(p => <div key={p.name} className="flex flex-wrap justify-between gap-2 border-t border-primary py-2">
          <span>{p.name}</span>
          <span className="text-secondary">{p.familiarization < p.familiarizationTarget
            ? 'Familiarization · ' + p.familiarization + ' / ' + p.familiarizationTarget
            : 'Baseline · ' + p.samples + ' / ' + RATING_WINDOW}</span>
        </div>)}
      </div>}
    </section>
  )
}

function Contributions({ result }: { result: Comparison }) {
  const { scenarios } = result
  const peak = Math.abs(scenarios[0]?.points ?? 0)
  return (
    <section className={panel + ' p-5'}>
      <h2 className="text-lg font-semibold">Scenario contributions</h2>
      {!scenarios.length ? <p className="mt-2 text-secondary">No qualified scenarios updated in this period. A new baseline starts contributing on its next training day.</p> : <>
        <p className="mt-1 text-xs text-secondary">Start and end show estimated scores or gauntlet times. Performance compares those estimates. Points use each day’s weights, so the two can move in different directions.</p>
        {/* One 2rem heading and up to ten 2.5rem rows. Reset the scroll on a period change. */}
        <div key={result.first.date} className="mt-3 max-h-[27rem] overflow-auto" role="region" aria-label="Scenario contributions" tabIndex={0}>
          <table className="w-full border-separate border-spacing-0 whitespace-nowrap text-right text-sm">
            <thead className="sticky top-0 z-10 bg-surface-2 text-xs text-secondary">
              <tr>{['Scenario', 'Start', 'End', 'Performance', 'Rating points'].map(label =>
                <th key={label} className="h-8 pl-4 font-medium first:pl-0 first:text-left">{label}</th>)}</tr>
            </thead>
            <tbody>
              {scenarios.map(({name, before, after, mode, percent, points}) => (
                <tr key={name} className="h-10 hover:bg-hover [&>*]:border-t [&>*]:border-primary">
                  <th scope="row" className="text-left font-medium">
                    <Link title={name} className="block max-w-[max(15rem,38vw)] truncate hover:text-accent-light hover:underline" to={scenariosScenarioPath(name)}>
                      {name} <ArrowUpRight aria-hidden size={14} className="inline text-secondary" />
                    </Link>
                  </th>
                  {[before, after].map((v, i) => <td key={i} className="pl-4">{formatNumber(v)}{mode === 'decay' && 's'}</td>)}
                  <td className={'pl-4 ' + tone(percent)}>{signed(percent)}%</td>
                  <td className={'w-44 pl-4 font-semibold ' + tone(points)}>
                    <div className="flex items-center justify-end gap-2">
                      <div aria-hidden className="hidden h-1.5 flex-1 justify-end sm:flex">
                        <span className="rounded-full bg-current" style={{width: peak ? Math.abs(points) / peak * 100 + '%' : 0}} />
                      </div>
                      <span className="min-w-[4rem]">{signed(points)}</span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>}
    </section>
  )
}
