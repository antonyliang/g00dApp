import { useMemo, useState } from 'react'
import { recentPlot, type HistoryRanks } from '../../lib/trainer/summary'
import type { ScenarioRun } from '../../lib/trainer/tracker'
import { formatNumber } from '../../lib/utils'

type Props = {
  runs: readonly ScenarioRun[]
  targets: readonly number[]
  overlay?: HistoryRanks
  preview: number | null
  thresholdRatio: number
  personalBest: number | null
}

const caption = 'text-sm text-secondary'
const metric = 'text-2xl font-semibold leading-tight'
const ink = 'var(--score-line, var(--accent-primary))'

export function ScoreTrend({ runs, targets, overlay, preview, thresholdRatio, personalBest }: Props) {
  const [inspect, setInspect] = useState<ScenarioRun | null>(null)
  const { points, ticks, goalLines, bands } = useMemo(() => recentPlot(runs, targets, overlay), [runs, targets, overlay])
  const latest = points.at(-1)?.run
  const inspected = points.find(point => point.run === inspect)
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
        <figure className="relative text-xs text-secondary">
          {/* Start at the latest run when the plot overflows. Keep the points and labels chronological. */}
          <div className="overflow-x-auto" dir="rtl">
            <div dir="ltr" className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-3 pr-5" style={{ minWidth: 86 + points.length * (hasSens ? 32 : 25) }}>
              <div className="relative text-right">
                {ticks.map(({ score, y }) => (
                  <div key={y} className="relative h-0" style={{ top: y / 1.5 + '%' }}>
                    <span className="block -translate-y-1/2">{formatNumber(score, 3)}</span>
                  </div>
                ))}
              </div>
              <div className="relative h-[clamp(8.8rem,20.9vh,14.3rem)]" onMouseLeave={() => setInspect(null)}>
                <svg viewBox="0 0 660 150" preserveAspectRatio="none" className="absolute inset-0 w-full h-full"
                  role="img" aria-label={`Recent scores, oldest first: ${points.map(p => formatNumber(p.run.score)).join(', ')}`}>
                  {bands.map(band => <rect key={band.start} x="0" y={band.top} width="660" height={band.height}
                    fill={band.color} fillOpacity={0.16} />)}
                  {ticks.map(({ y }) => <path key={y} d={`M0 ${y}H660`} stroke="var(--chart-grid)" vectorEffect="non-scaling-stroke" />)}
                  {goalLines.map(({ score, y }) => (
                    <line key={score} aria-label={`Goal ${formatNumber(score)}`} x1="0" x2="660" y1={y} y2={y}
                      stroke="var(--text-secondary)" strokeWidth={1.5} strokeLinecap="round"
                      strokeDasharray="0 4" vectorEffect="non-scaling-stroke" />
                  ))}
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
                      className={`absolute left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full ${(inspected?.run ?? latest) === run ? 'w-2.5 h-2.5 ring-2 ring-surface-2' : 'w-1.5 h-1.5'}`} />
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
          {bands.length > 0 && <div className="flex flex-wrap gap-x-3 gap-y-1 mt-2">
            {bands.map(band => <span key={band.start} className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-sm" style={{ background: band.color }} />
              {band.name} {formatNumber(band.start)}
            </span>)}
          </div>}
          {inspected && (
            <figcaption className={`pointer-events-none absolute inset-x-0 mx-auto w-fit rounded bg-surface-3 px-2 py-1 text-primary shadow ${inspected.y < 75 ? 'bottom-0' : 'top-0'}`}>
              {new Date(inspected.run.ts).toLocaleString()} · {formatNumber(inspected.run.score)}
              {inspected.run.cm360 != null && ` · ${formatNumber(inspected.run.cm360)} cm/360`}
            </figcaption>
          )}
        </figure>
      ) : <p className="text-sm text-secondary py-6">Play a challenge to start your score history.</p>}
    </div>
  )
}
