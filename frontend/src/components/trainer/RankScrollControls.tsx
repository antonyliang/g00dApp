import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useState, type RefObject } from 'react'

// Keep navigation beside the section heading even when the native scrollbar
// is many screens below it. Each section owns its own scroll position.
export function RankScrollControls({ viewport }: { viewport: RefObject<HTMLDivElement> }) {
  const [left, setLeft] = useState(false)
  const [right, setRight] = useState(false)
  useEffect(() => {
    const node = viewport.current
    if (!node) return
    const measure = () => {
      setLeft(node.scrollLeft > 0)
      setRight(Math.ceil(node.scrollLeft + node.clientWidth) < node.scrollWidth)
    }
    measure()
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null
    observer?.observe(node)
    if (node.firstElementChild) observer?.observe(node.firstElementChild)
    node.addEventListener('scroll', measure)
    return () => {
      observer?.disconnect()
      node.removeEventListener('scroll', measure)
    }
  }, [viewport])

  if (!left && !right) return null
  function scroll(direction: 1 | -1) {
    const node = viewport.current
    if (node) node.scrollBy({ left: direction * node.clientWidth * 0.75, behavior: 'smooth' })
  }
  return <div className="flex items-center gap-1 text-xs text-secondary">
    <button type="button" aria-label="Show lower ranks" disabled={!left} onClick={() => scroll(-1)}
      className="rounded p-1 hover:bg-surface-3 disabled:opacity-30"><ChevronLeft size={16} /></button>
    Ranks
    <button type="button" aria-label="Show higher ranks" disabled={!right} onClick={() => scroll(1)}
      className="rounded p-1 hover:bg-surface-3 disabled:opacity-30"><ChevronRight size={16} /></button>
  </div>
}
