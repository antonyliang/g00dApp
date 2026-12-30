import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight } from 'lucide-react'
import { useNow } from '../../hooks/useNow'
import { usePageState } from '../../hooks/usePageState'
import { useRatingRuns } from '../../hooks/useRatingRuns'
import { aimRating, RATING_START_SCENARIOS, RATING_WINDOW, type RatingHistory } from '../../lib/analysis/aimRating'
import { localDateKey } from '../../lib/analysis/training'
import { formatDate, formatNumber, pluralize } from '../../lib/utils'
import { compareRating, signed, type Comparison, type Period } from './comparison'
import { RatingChart } from './RatingChart'
import { BenchmarkContext } from './BenchmarkContext'

const periods = [7, 14, 28, 90, 'all'] as const
const panel = 'rounded-xl border border-primary bg-surface-2'
const tone = (value: number) => value > 0 ? 'text-success' : value < 0 ? 'text-danger' : 'text-secondary'

export function AimRatingPage() {
  const { runs, error } = useRatingRuns()
  const today = localDateKey(useNow())
  const history = useMemo(() => runs && aimRating(runs, today), [runs, today])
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
            <span>Personal baseline of 1,000 on {formatDate(history.days[0].date)} · {history.qualified} qualified scenarios</span>
            <span>Updates after midnight, local time</span>
          </div>
        </section>
      ) : <Calibration history={history} />}
      <RatingGuide />
      {comparison && <BenchmarkContext history={history} />}
      {comparison && <Contributions result={comparison} />}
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
    <details className={panel + ' px-5'}>
      <summary className="cursor-pointer py-3 font-semibold hover:text-accent-light">How Aim Rating works</summary>
      <div className="grid gap-5 pb-5 text-secondary leading-relaxed md:grid-cols-2">
        <div>
          <h3 className="mb-1 font-semibold text-primary">What does a 40-point gain mean?</h3>
          <p>At any starting rating, +40 points means about 2.81% higher measured performance. A typical score of 100 would become 102.81 if every scenario improved equally. A gain of 1,000 points doubles the index. This tracks your own progress across changing scenarios. It can’t rank you against other players or measure each aiming skill separately.</p>
        </div>
        <div>
          <h3 className="mb-1 font-semibold text-primary">Which runs count?</h3>
          <p>Each scenario’s first 40 runs are for familiarization. We then sample up to eight runs evenly across each day. The next 40 samples establish its baseline. Your rating starts at 1,000 when ten scenarios qualify. New baselines earn no points. All sensitivities count together.</p>
        </div>
        <div>
          <h3 className="mb-1 font-semibold text-primary">How is performance measured?</h3>
          <p>We drop the two highest and two lowest scores from the latest 40 samples, then average the rest. A run from 30 days ago carries half the weight of a fresh one. Higher scores are better. For timed gauntlets we compare speed, so a shorter completion time is better.</p>
        </div>
        <div>
          <h3 className="mb-1 font-semibold text-primary">How do scenarios affect the total?</h3>
          <p>Each day we average proportional changes on a logarithmic scale, weighted by confidence across all qualified scenarios. A fully active scenario has the same weight whether you play it every week or every day. Unplayed scenarios contribute zero change. After 28 days away, their weight halves every 30 days. Each return run restores five percentage points for future updates, up to full weight. Time off alone never changes your rating.</p>
        </div>
      </div>
    </details>
  )
}

function Calibration({ history }: { history: RatingHistory }) {
  const pending = history.progress.filter(p => p.samples < RATING_WINDOW).slice(0, 10)
  return (
    <section className={panel + ' space-y-3 p-5'}>
      <h2 className="text-lg font-semibold">Aim Rating</h2>
      <p className="text-2xl font-semibold">{history.qualified} of {RATING_START_SCENARIOS} scenarios qualified</p>
      <p className="text-secondary">Your personal rating starts at 1,000. Each scenario needs 40 practice runs, then 40 baseline samples with up to eight per day. Today’s runs count after midnight.</p>
      {pending.length > 0 && <div>
        <h3 className="mb-2 font-semibold">Closest to qualifying</h3>
        {pending.map(p => <div key={p.name} className="flex flex-wrap justify-between gap-2 border-t border-primary py-2">
          <span>{p.name}</span>
          <span className="text-secondary">{p.familiarization < RATING_WINDOW ? 'Familiarization · ' + p.familiarization : 'Baseline · ' + p.samples} / {RATING_WINDOW}</span>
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
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-right text-sm">
            <thead className="text-xs text-secondary">
              <tr>{['Scenario', 'Start', 'End', 'Performance', 'Rating points'].map(label =>
                <th key={label} className="whitespace-nowrap py-2 pl-4 font-medium first:pl-0 first:text-left">{label}</th>)}</tr>
            </thead>
            <tbody>
              {scenarios.map(({name, before, after, mode, percent, points}) => (
                <tr key={name} className="border-t border-primary hover:bg-hover">
                  <th scope="row" className="py-2.5 text-left font-medium">
                    <Link className="hover:text-accent-light hover:underline" to={'/scenarios?scenario=' + encodeURIComponent(name)}>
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
