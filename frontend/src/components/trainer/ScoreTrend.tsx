import { useId, useMemo, useState } from 'react'
import { recentPlot } from '../../lib/trainer/summary'
import type { ScenarioRun } from '../../lib/trainer/tracker'
import { formatNumber } from '../../lib/utils'

type Props = {
  runs: readonly ScenarioRun[]
  target: number | null
  seedRatio?: number
  personalBest: number | null
}

const caption = 'block text-[11px] font-mono font-semibold tracking-widest uppercase text-secondary'
const metric = 'block text-[clamp(1.15rem,2vw,1.75rem)] leading-tight tracking-tight font-semibold'

export function ScoreTrend({ runs, target, seedRatio, personalBest }: Props) {
  const gradient = useId()
  const [inspect, setInspect] = useState<number | null>(null)
  const { points, targetY } = useMemo(() => recentPlot(runs, target), [runs, target])
  const latest = points.at(-1)?.run
  const inspected = points.find(point => point.run.ts === inspect)?.run
  const delta = latest && target != null ? latest.score - target : null
  const path = points.map(p => `${p.x},${p.y}`).join(' ')

  return (
    <div className="tabular-nums">
      <dl className="flex flex-wrap items-end gap-x-[5%] gap-y-3 my-4">
        <div className="grow">
          <dt className={caption}>Last score</dt>
          <dd className="text-[clamp(2rem,4.5vw,4.5rem)] font-semibold leading-[1.1] tracking-[-0.05em]">
            {formatNumber(latest?.score)}
          </dd>
        </div>
        <div className="grow">
          <dt className={caption}>Target{seedRatio != null && ` · ${formatNumber(seedRatio * 100)}%`}</dt>
          <dd className={metric}>{formatNumber(target)}</dd>
          <dd className={`text-xs ${delta != null && delta >= 0 ? 'text-success' : 'text-secondary'}`}>
            {delta == null ? 'Awaiting score' : `${delta > 0 ? '+' : ''}${formatNumber(delta)} vs target`}
          </dd>
        </div>
        <div className="grow">
          <dt className={caption}>Personal best</dt>
          <dd className={metric}>{formatNumber(personalBest)}</dd>
          <dd className="text-xs text-secondary">All time</dd>
        </div>
      </dl>
      {latest ? (
        <figure>
          <div className="relative h-[clamp(7rem,18vh,13rem)]" onMouseLeave={() => setInspect(null)}>
            <svg viewBox="0 0 660 150" preserveAspectRatio="none" className="absolute inset-0 w-full h-full"
              role="img" aria-label={`Recent scores, oldest first: ${points.map(p => formatNumber(p.run.score)).join(', ')}`}>
              <defs>
                <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
                  <stop stopColor="var(--success)" stopOpacity=".26" />
                  <stop offset="1" stopColor="var(--success)" stopOpacity="0" />
                </linearGradient>
              </defs>
              {[15, 55, 95, 135].map(y => <path key={y} d={`M0 ${y}H660`} stroke="var(--border-primary)" />)}
              {targetY != null && <path d={`M0 ${targetY}H660`} stroke="var(--accent-primary)" strokeWidth={2}
                strokeDasharray="6 5" vectorEffect="non-scaling-stroke" />}
              {points.length > 1 && <>
                <polygon points={`8,150 ${path} 652,150`} fill={`url(#${gradient})`} />
                <polyline points={path} fill="none" stroke="var(--success)" strokeWidth={3}
                  vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
              </>}
            </svg>
            {points.map(({ run, x, y }, i) => (
              <span key={i} className="absolute -translate-x-1/2 -translate-y-1/2 flex items-center justify-center w-6 h-6"
                style={{ left: `${x * 100 / 660}%`, top: `${y * 100 / 150}%` }}
                onMouseEnter={() => setInspect(run.ts)}>
                <span className={`rounded-full border-success border-2 ${(inspected ?? latest) === run ? 'bg-success w-3 h-3' : 'bg-surface-2 w-2.5 h-2.5'}`} />
              </span>
            ))}
          </div>
          <figcaption className="flex items-center justify-between gap-2 text-xs text-secondary flex-wrap">
            <span>{inspected
              ? `${new Date(inspected.ts).toLocaleString()} · ${formatNumber(inspected.score)}${inspected.cm360 != null ? ' · ' + formatNumber(inspected.cm360) + ' cm/360' : ''}`
              : `Last ${points.length} ${points.length === 1 ? 'run' : 'runs'}`}</span>
            {target != null && <span className="flex gap-2 items-center"><span className="w-5 border-t-2 border-dashed border-accent" />Target {formatNumber(target)}</span>}
          </figcaption>
        </figure>
      ) : <p className="text-sm text-secondary py-6">Play a challenge to start your score history.</p>}
    </div>
  )
}
