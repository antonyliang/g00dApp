import { useMemo, useState } from 'react'
import { recentPlot, type HistoryRanks } from '../../lib/trainer/summary'
import type { ScenarioRun } from '../../lib/trainer/tracker'
import { formatNumber } from '../../lib/utils'

type Props = {
  runs: readonly ScenarioRun[]
  target: number | null
  targets: number[]
  overlay?: HistoryRanks
  preview: number | null
  thresholdRatio: number
  personalBest: number | null
}

const caption = 'text-sm text-secondary'
const metric = 'text-2xl font-semibold leading-tight'
const ink = 'var(--score-line, var(--accent-primary))'

export function ScoreTrend({ runs, target: automatic, targets, overlay, preview, thresholdRatio, personalBest }: Props) {
  const [inspect, setInspect] = useState<ScenarioRun | null>(null)
  const [comparison, setComparison] = useState<number | null>(null)
  const manual = targets.length > 1 && comparison != null && targets.includes(comparison)
  const target = manual ? comparison : automatic
  const { points, ticks, targetY, bands } = useMemo(() => recentPlot(runs, target, overlay), [runs, target, overlay])
  const latest = points.at(-1)?.run
  const inspected = points.find(point => point.run === inspect)?.run
  const delta = latest && preview != null ? latest.score - preview : null
  const path = points.map(p => `${p.x},${p.y}`).join(' ')
  const hasSens = points.some(p => p.run.cm360 != null)

  return (
    <div className="tabular-nums">
      <dl className="flex flex-wrap items-start gap-x-[5%] gap-y-3 mt-5 mb-3">
        <div className="grow">
          <dt className={caption}>Last score</dt>
          <dd className={metric}>{formatNumber(latest?.score)}</dd>
          {delta != null && <dd className={`text-xs ${delta >= 0 ? 'text-success' : 'text-secondary'}`}>
            {delta > 0 ? '+' : ''}{formatNumber(delta)} vs preview
          </dd>}
        </div>
        <div className="grow">
          <dt className={caption}>Target preview · {formatNumber(thresholdRatio * 100)}%</dt>
          <dd className={metric} title="Based on your current personal best. Saved goals stay unchanged.">
            {formatNumber(preview)}
          </dd>
        </div>
        <div className="grow">
          <dt className={caption}>Personal best</dt>
          <dd className={metric}>{formatNumber(personalBest)}</dd>
        </div>
      </dl>
      {latest ? (
        <figure className="text-xs text-secondary">
          <div className="overflow-x-auto">
            <div className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-3 pr-3" style={{ minWidth: 86 + points.length * 32 }}>
              <div className="relative text-right">
                {ticks.map(({ score, y }) => (
                  <div key={y} className="relative h-0" style={{ top: y / 1.5 + '%' }}>
                    <span className="block -translate-y-1/2">{formatNumber(score, 3)}</span>
                  </div>
                ))}
              </div>
              <div className="relative h-[clamp(8rem,19vh,13rem)]" onMouseLeave={() => setInspect(null)}>
                <svg viewBox="0 0 660 150" preserveAspectRatio="none" className="absolute inset-0 w-full h-full"
                  role="img" aria-label={`Recent scores, oldest first: ${points.map(p => formatNumber(p.run.score)).join(', ')}`}>
                  {bands.map(band => <rect key={band.start} x="0" y={band.top} width="660" height={band.height}
                    fill={band.color} fillOpacity={0.16} />)}
                  {ticks.map(({ y }) => <path key={y} d={`M0 ${y}H660`} stroke="var(--chart-grid)" vectorEffect="non-scaling-stroke" />)}
                  {targetY != null && <path d={`M0 ${targetY}H660`} stroke="var(--text-secondary)" strokeWidth={1}
                    strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />}
                  {points.length > 1 && <polyline points={path} fill="none" stroke={ink} strokeWidth={1.75}
                    vectorEffect="non-scaling-stroke" strokeLinejoin="round" />}
                </svg>
                {points.map(({ run, x, y }, i) => (
                  <span key={i} tabIndex={0} role="img"
                    aria-label={`Run ${i + 1}, score ${formatNumber(run.score)}${run.cm360 != null ? ', ' + formatNumber(run.cm360) + ' cm/360' : ''}`}
                    className="absolute inset-y-0 w-6 -translate-x-1/2 cursor-crosshair hover:bg-surface-3/40"
                    style={{ left: x / 6.6 + '%' }}
                    onMouseEnter={() => setInspect(run)} onFocus={() => setInspect(run)} onBlur={() => setInspect(null)}>
                    <span style={{ top: y / 1.5 + '%', background: ink }}
                      className={`absolute left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full ${(inspected ?? latest) === run ? 'w-2.5 h-2.5 ring-2 ring-surface-2' : 'w-1.5 h-1.5'}`} />
                  </span>
                ))}
              </div>
              {hasSens && <>
                <span className="text-right">cm/360</span>
                <div className="relative">
                  {points.map(({ run, x }, i) => <span key={i} className="absolute -translate-x-1/2"
                    style={{ left: x / 6.6 + '%' }}>{formatNumber(run.cm360)}</span>)}
                </div>
              </>}
            </div>
          </div>
          <figcaption className="flex items-center justify-between gap-2 flex-wrap mt-3">
            <span>{inspected
              ? `${new Date(inspected.ts).toLocaleString()} · ${formatNumber(inspected.score)}${inspected.cm360 != null ? ' · ' + formatNumber(inspected.cm360) + ' cm/360' : ''}`
              : `Last ${points.length} ${points.length === 1 ? 'run' : 'runs'}`}</span>
            {target != null && <span className="flex gap-2 items-center">
              <span className="w-5 border-t border-dashed border-secondary" />
              {targets.length > 1 ? (
                <select aria-label="Chart target" className="bg-surface-2 text-primary cursor-pointer" value={manual ? comparison : ''}
                  onChange={event => setComparison(event.target.value === '' ? null : Number(event.target.value))}>
                  <option value="">Goal {formatNumber(automatic)} · Auto</option>
                  {targets.map(score => <option key={score} value={score}>Goal {formatNumber(score)}</option>)}
                </select>
              ) : `Goal ${formatNumber(target)}`}
            </span>}
          </figcaption>
          {bands.length > 0 && <div className="flex flex-wrap gap-x-3 gap-y-1 mt-2">
            <span>{overlay?.label}</span>
            {bands.map(band => <span key={band.start} className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-sm" style={{ background: band.color }} />
              {band.name} {formatNumber(band.start)}
            </span>)}
          </div>}
        </figure>
      ) : <p className="text-sm text-secondary py-6">Play a challenge to start your score history.</p>}
    </div>
  )
}
