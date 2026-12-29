import { Trophy } from 'lucide-react'
import type { TrackedPlay } from '../../lib/trainer/tracker'
import { formatNumber } from '../../lib/utils'

/**
 * Renders one play credited to a goal. Every credited play cleared the target —
 * attempts that qualified nowhere never reach a goal — so the only distinctions
 * left are whether it set a personal best and whether the goal still had room
 * for it.
 */
export function PlayChip({ play }: { play: TrackedPlay }) {
  const { score, cm360, isPB, overflow } = play

  const cls = isPB
    ? 'bg-amber-400/20 text-amber-300 border-amber-400 ring-1 ring-amber-400/60'
    : overflow
      ? 'bg-surface-3 text-secondary border-border-secondary'
      : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/60'

  const title = [
    formatNumber(score),
    cm360 != null ? `${formatNumber(cm360)} cm/360` : null,
    isPB ? 'new PB' : null,
    overflow ? 'extra — the goal was already met' : null,
  ].filter(Boolean).join(' · ')

  return (
    <span
      className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border text-xs tabular-nums ${cls}`}
      title={title}
    >
      {isPB && <Trophy size={10} />}
      {formatNumber(score)}
    </span>
  )
}
