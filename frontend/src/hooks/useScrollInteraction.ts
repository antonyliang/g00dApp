import { useEffect } from 'react'

export type ScrollInteractionOptions = {
  // Enable drag-to-scroll on the horizontal axis. Click and drag the container to scroll.
  // Skips when the initial pointerdown lands on an interactive element or a `.cursor-col-resize` handle.
  drag?: boolean
  // Enable wheel → horizontal scroll mapping when content overflows horizontally.
  wheelToHorizontal?: boolean
  // For wheelToHorizontal: ignore wheel events when the cursor is left of this px offset
  // (measured from the container's left edge). Lets columns to the left scroll vertically.
  excludeLeftWidth?: number
}

const DRAG_SKIP_SELECTOR = 'button, a, input, textarea, select, [role="button"]'
const DRAG_THRESHOLD = 6

// Combined scroll interactions for horizontally-scrolling tables/lists:
// (1) click-and-drag to scroll, (2) vertical wheel mapped to horizontal scroll.
export function useScrollInteraction(
  ref: React.RefObject<HTMLElement>,
  options: ScrollInteractionOptions = {}
) {
  const { drag = false, wheelToHorizontal = false, excludeLeftWidth } = options

  // Drag-to-scroll
  useEffect(() => {
    const el = ref.current
    if (!el || !drag) return

    let down = false
    let dragging = false
    let startX = 0
    let startScrollLeft = 0
    let pointerId: number | null = null

    const shouldSkip = (target: EventTarget | null) => {
      if (!(target instanceof Element)) return false
      if (target.closest(DRAG_SKIP_SELECTOR)) return true
      if (target.closest('.cursor-col-resize')) return true
      return false
    }

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return
      if (shouldSkip(e.target)) return
      down = true
      dragging = false
      startX = e.clientX
      startScrollLeft = el.scrollLeft
      pointerId = e.pointerId
      try { el.setPointerCapture(pointerId) } catch { }
    }

    const onPointerMove = (e: PointerEvent) => {
      if (!down || e.pointerId !== pointerId) return
      const dx = e.clientX - startX
      if (!dragging && Math.abs(dx) < DRAG_THRESHOLD) return
      dragging = true
      document.body.style.userSelect = 'none'
      el.style.cursor = 'grabbing'
      e.preventDefault()
      el.scrollLeft = Math.max(0, startScrollLeft - dx)
    }

    const onPointerUp = (e: PointerEvent) => {
      if (!down || e.pointerId !== pointerId) return
      down = false
      dragging = false
      pointerId = null
      document.body.style.userSelect = ''
      el.style.cursor = ''
      try { el.releasePointerCapture(e.pointerId) } catch { }
    }

    el.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('pointermove', onPointerMove, { passive: false })
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerUp)

    return () => {
      el.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('pointercancel', onPointerUp)
      document.body.style.userSelect = ''
      try { if (pointerId != null) el.releasePointerCapture(pointerId) } catch { }
    }
  }, [ref, drag])

  // Wheel → horizontal mapping
  useEffect(() => {
    const el = ref.current
    if (!el || !wheelToHorizontal) return

    const handler = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth) return
      if (excludeLeftWidth != null) {
        const rect = el.getBoundingClientRect()
        if (e.clientX - rect.left < excludeLeftWidth) return
      }
      const { deltaX, deltaY } = e
      if (Math.abs(deltaY) <= Math.abs(deltaX)) return
      const atLeft = el.scrollLeft === 0
      const atRight = Math.ceil(el.scrollLeft + el.clientWidth) >= el.scrollWidth
      const willScroll = (deltaY > 0 && !atRight) || (deltaY < 0 && !atLeft)
      if (willScroll) {
        el.scrollLeft += deltaY
        e.preventDefault()
        e.stopPropagation()
      }
    }
    el.addEventListener('wheel', handler, { passive: false })
    return () => el.removeEventListener('wheel', handler)
  }, [ref, wheelToHorizontal, excludeLeftWidth])
}
