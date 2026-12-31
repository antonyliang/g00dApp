import type { CSSProperties } from 'react'
import { cellFill, computeFillColor } from '../../lib/benchmarks/ui'
import { MISSING_STR } from '../../lib/constants'
import { formatNumber } from '../../lib/utils'
import type { RankDef } from '../../types/ipc'

const VALUE_STYLES: Record<'shaded' | 'outlined', { className: string; style: CSSProperties }> = {
  shaded: {
    className: 'w-full h-full py-1 flex items-center justify-center',
    style: { background: 'radial-gradient(circle, var(--shadow-secondary), rgba(0, 0, 0, 0))' },
  },
  outlined: {
    className: 'font-bold py-1 text-white',
    style: { textShadow: '-1px 0 #000, 1px 0 #000, 0 -1px #000, 0 1px #000' },
  },
}

type RankCellProps = {
  /** The rank's position in `ranks`. */
  index: number
  score: number
  thresholds: number[]
  ranks: RankDef[]
  value?: keyof typeof VALUE_STYLES
}

/** One rank's target score, filled by how far the score has come toward it. */
export function RankCell({ index, score, thresholds, ranks, value = 'shaded' }: RankCellProps) {
  const target = thresholds?.[index + 1]
  const { className, style } = VALUE_STYLES[value]
  return (
    <div className="text-[12px] text-center px-4 rounded relative overflow-hidden flex items-center justify-center bg-surface-2">
      <div className="absolute inset-y-0 left-0 rounded-l transition-all duration-150"
        style={{ width: `${Math.round(cellFill(index, score, thresholds) * 100)}%`, background: computeFillColor(score, thresholds, ranks) }} />
      <span className={`relative z-10 ${className}`} style={style}>{target != null ? formatNumber(target) : MISSING_STR}</span>
    </div>
  )
}
