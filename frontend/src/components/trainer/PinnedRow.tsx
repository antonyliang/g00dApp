import type { ReactNode } from 'react'

type PinnedRowProps = {
  /** Labels and names. Pinned to the left edge; truncates rather than pushing right. */
  left: ReactNode
  /** Controls. Pinned to the right edge, on an opaque backing. */
  right: ReactNode
}

/**
 * A Trainer row whose two ends both survive horizontal scrolling.
 *
 * The Trainer page is one wide horizontal scroller, so the rank columns run well
 * past the viewport. A plain row would park its right-hand controls out past the
 * last rank column, reachable only by scrolling; pinning each group to its own
 * edge keeps both on screen at any scroll offset. The backing on the right group
 * is what stops a long name pinned left from reading through the controls.
 */
export function PinnedRow({ left, right }: PinnedRowProps) {
  return (
    <div className="flex items-center gap-2 justify-between">
      <div className="sticky left-0 min-w-0 flex items-center gap-2">{left}</div>
      <div className="sticky right-0 shrink-0 flex items-center gap-2 pl-2 bg-surface">{right}</div>
    </div>
  )
}
