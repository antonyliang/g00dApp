import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, ChevronRight } from 'lucide-react'
import { useNow } from '../../hooks/useNow'
import { usePageState } from '../../hooks/usePageState'
import { useScenarioModifiers } from '../../hooks/useScenarioModifiers'
import { useRatingRuns } from '../../hooks/useRatingRuns'
import { aimRating, PROVISIONAL_START_FAMILIES, RATING_START_FAMILIES, RATING_WINDOW, type RatingHistory } from '../../lib/analysis/aimRating'
import { MIN_RETURN_COVERAGE, MIN_RETURN_DAYS, RECALIBRATION_THRESHOLD, type RatingForm } from '../../lib/analysis/ratingForm'
import { localDateKey } from '../../lib/analysis/training'
import { scenariosScenarioPath } from '../../lib/routes'
import { formatDate, formatNumber, normalizeScenarioKey, pluralize } from '../../lib/utils'
import { compareRating, progressPercent, signed, type Comparison, type Period } from './comparison'
import { RatingChart } from './RatingChart'

const periods = [7, 14, 28, 90, 'all'] as const
const panel = 'rounded-xl border border-primary bg-surface-2'
const tone = (value: number) => value > 0 ? 'text-success' : value < 0 ? 'text-danger' : 'text-secondary'

export function AimRatingPage() {
  const { runs, error } = useRatingRuns()
  const today = localDateKey(useNow())
  const { modifiers, overrides } = useScenarioModifiers()
  const history = useMemo(() => runs && aimRating(runs, today, modifiers, overrides), [runs, today, modifiers, overrides])
  const [period, setPeriod] = usePageState<Period>('period', 14)
  const [includeEarly, setIncludeEarly] = usePageState('includeProvisional', false)
  if (error) return <p role="alert" className="p-6 text-center">Couldn’t read your rating history. Check the stats directory in Settings. {error}</p>
  if (!history) return <p role="status" className="p-6 text-center text-secondary">Reading your full training history…</p>
  const { form } = history
  const calibrationDate = history.days[0]?.date
  const canIncludeEarly = calibrationDate && history.provisional.length > 1 &&
    (period === 'all' || history.days.length <= period)
  // Keep the provisional close on calibration day for its final contribution.
  const days = !calibrationDate ? history.provisional
    : canIncludeEarly && includeEarly ? history.provisional.concat(history.days.slice(1)) : history.days
  const comparison = compareRating(days, period)
  return (
    <div className="h-full space-y-4 overflow-y-auto pr-1 text-sm">
      {comparison ? (
        <section className={panel} aria-label="Aim Rating history">
          <header className="flex flex-wrap items-center justify-between gap-2 px-5 pt-4">
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              Aim Rating
              <span className="rounded bg-surface-3 px-2 py-1 text-xs text-accent-light">
                {!calibrationDate ? 'Provisional' : form?.status === 'recalibrating' ? 'Recalibrating' : 'Calibrated'}
              </span>
            </h2>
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
              {form && <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-secondary">
                <span>Overall confidence <strong className="text-primary">{progressPercent(form.confidence)}</strong></span>
                <span>Peak rating <strong className="text-primary">{formatNumber(form.peak, 1)}</strong></span>
              </div>}
              <div className="relative h-[clamp(320px,42vh,520px)]">
                <RatingChart days={comparison.days} calibrationDate={calibrationDate} />
              </div>
            </div>
            <Interpretation result={comparison} />
          </div>
          {form?.recovery && <ReturnSummary recovery={form.recovery} current={comparison.last.rating}
            recalibrating={form.status === 'recalibrating'} />}
          <div className="flex flex-wrap justify-between gap-2 border-t border-primary px-5 py-3 text-xs text-secondary">
            {calibrationDate
              ? <span>Personal baseline of 1,000 on {formatDate(calibrationDate)} · {history.qualified} qualified families</span>
              : <span>Early estimates can fluctuate. When you calibrate, the whole curve shifts so that day lands at 1,000.</span>}
            {canIncludeEarly && <label className="flex cursor-pointer items-center gap-2">
              <input type="checkbox" checked={includeEarly} onChange={event => setIncludeEarly(event.target.checked)} />
              Include provisional history
            </label>}
            <span>Updates after midnight, local time</span>
          </div>
        </section>
      ) : null}
      {!calibrationDate && <Calibration history={history} />}
      {comparison && <Contributions result={comparison} progress={history.progress} />}
      <RatingGuide />
    </div>
  )
}

type Recovery = NonNullable<RatingForm['recovery']>

function ReturnSummary({ recovery, current, recalibrating }: {
  recovery: Recovery
  current: number
  recalibrating: boolean
}) {
  const { preBreak, low, trainingDays, coverage, returnDate, recoveredDate } = recovery
  const delta = current - preBreak
  const lost = preBreak - low
  return <section aria-label="Return to training" className="space-y-2 border-t border-primary px-5 py-3 text-sm">
    <div className="flex flex-wrap gap-x-5 gap-y-1">
      <h3 className="font-semibold">{returnDate ? 'Returned ' + formatDate(returnDate) : 'Time away'}</h3>
      <span>Pre-break rating <b>{formatNumber(preBreak, 1)}</b></span>
      {recoveredDate && <span className="font-semibold text-success">Pre-break rating regained {formatDate(recoveredDate)}</span>}
      {returnDate && !recoveredDate && <span className={tone(delta)}>{signed(delta, 1)} pts vs. pre-break</span>}
      {returnDate && !recoveredDate && lost >= 0.1 && current >= low && <>
        <span>{signed(current - low, 1)} pts since the low of {formatNumber(low, 1)}</span>
        <span className="font-semibold text-accent-light">{progressPercent((current - low) / lost)} of lost points regained</span>
      </>}
    </div>
    {!returnDate && <p className="text-secondary">Time away lowers confidence. Your rating stays at its last measured value until you train again.</p>}
    {recalibrating && <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-secondary">
      <strong>Recalibration targets</strong>
      <span>Overall confidence ≥ {progressPercent(RECALIBRATION_THRESHOLD)}</span>
      <span>Rated days {trainingDays} (target {MIN_RETURN_DAYS})</span>
      <span>Profile coverage {progressPercent(coverage)} (target {progressPercent(MIN_RETURN_COVERAGE)})</span>
    </div>}
  </section>
}

function Interpretation({ result }: { result: Comparison }) {
  const { percent, points, days, first, families, improved, previousPoints } = result
  const span = days.length - 1
  return (
    <aside className="space-y-3 rounded-lg bg-surface-3 p-4" aria-live="polite">
      <div>
        <h3 className="font-semibold">What this means</h3>
        <p className={'mt-2 text-3xl font-semibold tracking-tight ' + tone(percent)}>{signed(percent)}%</p>
        <p className="mt-1 text-secondary">Change in measured performance{span > 0 && ' over ' + pluralize(span, 'day')}</p>
      </div>
      {points !== 0 ? <p className="leading-relaxed">
        Across your rated families, that’s equivalent to a typical score moving from <b>1,000</b> to <b>{formatNumber(1000 * (1 + percent / 100))}</b>.
        Individual results vary.
      </p> : <p>{span === 0 ? 'Future changes will appear here.' : 'Your overall rating held steady.'}</p>}
      <dl className="space-y-2 border-t border-secondary pt-3 text-xs">
        <div className="flex justify-between"><dt>Starting rating</dt><dd>{formatNumber(first.rating, 1)}</dd></div>
        {previousPoints !== null && <div className="flex justify-between"><dt>Previous {span} days</dt><dd>{signed(previousPoints, 1)} pts</dd></div>}
        <div className="flex justify-between"><dt>Families improved</dt><dd>{families.length ? improved + ' of ' + families.length + ' updated' : 'None updated'}</dd></div>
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
          <p>A new scenario takes 40 practice runs. Once its family has 40 plays on completed days, a variant needs only 24 practice runs. Each variant then establishes its own baseline over 40 effective runs. All sensitivities count together. Your calibrated rating starts at 1,000 when ten families qualify.</p>
        </div>
        <div>
          <h3 className="mb-1 font-semibold text-primary">What does the dashed line mean?</h3>
          <p>Provisional ratings start at 1,000 with three families. Each variant needs two training days, five practice runs (three for a familiar family) and eight effective runs. Its influence grows from 20% confidence at eight effective runs to 100% at 40.</p>
          <p className="mt-2">The calibration marker anchors the earlier curve at 1,000 without changing its point gains. Select All time and include provisional history to see both stages together.</p>
        </div>
        <div>
          <h3 className="mb-1 font-semibold text-primary">How is performance measured?</h3>
          <p>After practice, every run counts. Each scenario gets up to eight runs of weight per day, so 20 runs count as 0.4 each. We average the latest 40 effective runs after trimming the highest and lowest 5% by weight. A run from 30 days ago normally carries half the weight of a fresh one. After a long break, older runs carry less weight so your estimate responds faster to recent scores. Higher scores are better. For timed gauntlets we compare speed, so a shorter completion time is better.</p>
        </div>
        <div>
          <h3 className="mb-1 font-semibold text-primary">How do families affect the total?</h3>
          <p>We compare each variant with its own prior performance. Variants like BeanTS and BeanTS Larger share one family’s influence in proportion to their confidence. The strongest confidence sets the family’s total weight. Adjust grouping under Settings → Advanced → Aim Rating.</p>
          <p className="mt-2">We average proportional changes on a logarithmic scale. New baselines and unplayed scenarios contribute zero change. After 28 days away, their weight halves every 30 days. Each return run restores ten percentage points for future updates, up to full weight. Time off alone never changes your rating.</p>
        </div>
        <div>
          <h3 className="mb-1 font-semibold text-primary">What happens after a break?</h3>
          <p>Overall confidence gives more weight to families you practice regularly. Each family uses its most confident variant. Coverage measures how much of that practice profile you’ve trained since returning. Your profile gradually adapts as your routine changes.</p>
          <p className="mt-2">Below {progressPercent(RECALIBRATION_THRESHOLD)} overall confidence, your rating enters recalibration. To finish, restore that confidence and train across at least {progressPercent(MIN_RETURN_COVERAGE)} of your weighted profile over at least {MIN_RETURN_DAYS} rated days. You can finish before you regain your pre-break rating.</p>
          <p className="mt-2">Recovering from a drop restores the points lost first. Progress beyond your previous level earns new gains.</p>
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
      {history.provisional.length === 0 ? <>
        <h2 className="text-lg font-semibold">Aim Rating</h2>
        <p className="text-secondary">Provisional rating · {history.provisionalQualified} of {PROVISIONAL_START_FAMILIES} families ready. Train one variant per family on at least two days, with five practice runs followed by eight effective runs.</p>
      </> : <h2 className="text-lg font-semibold">Calibration progress</h2>}
      <p className="text-2xl font-semibold">{history.qualified} of {RATING_START_FAMILIES} families qualified</p>
      <progress className="block h-1.5 w-full" aria-label="Families qualified for calibration" value={history.qualified} max={RATING_START_FAMILIES} />
      <p className="text-secondary">Your calibrated rating starts at 1,000. One variant qualifies a family. Each scenario needs 40 practice runs, or 24 once its family is familiar, then 40 effective runs at up to eight per day. Today’s runs count after midnight.</p>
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

function Contributions({ result, progress }: { result: Comparison; progress: RatingHistory['progress'] }) {
  const { families } = result
  const peak = Math.abs(families[0]?.points ?? 0)
  const members = new Map<string, string[]>()
  for (const { family, name } of progress) {
    const names = members.get(family) ?? []
    names.push(name)
    members.set(family, names)
  }
  return (
    <section className={panel + ' p-5'}>
      <h2 className="text-lg font-semibold">Family contributions</h2>
      {!families.length ? <p className="mt-2 text-secondary">No qualified families updated in this period. A new baseline starts contributing on its next training day.</p> : <>
        <p className="mt-1 text-xs text-secondary">Daily confidence sets each variant’s share of family performance. Rating points also reflect the family’s share of your rating. Recovery restores the original points lost. Expand a family to see estimated scores or gauntlet times.</p>
        <div key={result.first.date} className="mt-3 max-h-[27rem] overflow-auto" role="region" aria-label="Family contributions" tabIndex={0}>
          <table className="w-full border-separate border-spacing-0 whitespace-nowrap text-right text-sm">
            <thead className="sticky top-0 z-10 bg-surface-2 text-xs text-secondary">
              <tr>{['Scenario family', 'Variants', 'Start', 'End', 'Performance', 'Rating points'].map(label =>
                <th key={label} className="h-8 pl-4 font-medium first:pl-0 first:text-left">{label}</th>)}</tr>
            </thead>
            {families.map(entry => <FamilyRows key={entry.family} entry={entry} peak={peak}
              names={members.get(entry.family) ?? []} />)}
          </table>
        </div>
      </>}
    </section>
  )
}

type Family = Comparison['families'][number]
const rowStyle = 'h-10 hover:bg-hover [&>*]:border-t [&>*]:border-primary'

function FamilyRows({ entry, names, peak }: { entry: Family; names: string[]; peak: number }) {
  const [expanded, setExpanded] = useState(false)
  const { family, scenarios, percent, points } = entry
  const grouped = names.length > 1
  const label = names.find(name => normalizeScenarioKey(name) === family) ?? family
  const updated = new Set(scenarios.map(s => s.name))
  return <tbody>
    <tr className={rowStyle}>
      <th scope="row" className="text-left font-medium">
        {grouped ? <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}
          className="flex w-full items-center gap-2 text-left hover:text-accent-light">
          <ChevronRight aria-hidden size={16} className={expanded ? 'rotate-90' : ''} />
          <span className="max-w-[max(15rem,32vw)] truncate" title={label}>{label}</span>
        </button> : <ScenarioLink name={scenarios[0].name} />}
      </th>
      <td className="pl-4 text-secondary">{names.length}</td>
      {grouped ? <td colSpan={2} /> : <Estimates scenarios={scenarios} />}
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
    {expanded && grouped && <>
      {scenarios.map(scenario => <tr key={scenario.mode + scenario.name} className={rowStyle + ' bg-surface'}>
        <th scope="row" className="pl-6 text-left font-normal"><ScenarioLink name={scenario.name} /></th>
        <td />
        <Estimates scenarios={[scenario]} />
        <td className={'pl-4 ' + tone(scenario.percent)}>{signed(scenario.percent)}%</td>
        <td className={'pl-4 ' + tone(scenario.points)}>{signed(scenario.points)}</td>
      </tr>)}
      {names.filter(name => !updated.has(name)).map(name => <tr key={'idle' + name} className={rowStyle + ' bg-surface text-secondary'}>
        <th scope="row" className="pl-6 text-left font-normal"><ScenarioLink name={name} /></th>
        <td colSpan={5} className="pl-4 text-xs">No rating update</td>
      </tr>)}
    </>}
  </tbody>
}

function ScenarioLink({ name }: { name: string }) {
  return <Link title={name} className="block max-w-[max(15rem,32vw)] truncate hover:text-accent-light hover:underline"
    to={scenariosScenarioPath(name)}>
    {name} <ArrowUpRight aria-hidden size={14} className="inline text-secondary" />
  </Link>
}

function Estimates({ scenarios }: { scenarios: Family['scenarios'] }) {
  // An independent scenario may have both score and time estimates across calibration.
  return <>{(['before', 'after'] as const).map(field => <td key={field} className="pl-4">
    {scenarios.map(s => <div key={s.mode}>{formatNumber(s[field])}{s.mode === 'decay' && 's'}</div>)}
  </td>)}</>
}
