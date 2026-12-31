import { GripVertical, LayoutGrid } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { Benchmark } from '../../types/ipc'

type Props = {
  ids: string[]
  byId: Record<string, Benchmark>
  selected: string | null
  onOpen: (id: string) => void
  onExplore: () => void
  onMove: (from: string, to: string) => void
}

export function PinnedBenchmarks({ ids, byId, selected, onOpen, onExplore, onMove }: Props) {
  const active = useRef<HTMLButtonElement>(null)
  const [dragging, setDragging] = useState('')
  const [over, setOver] = useState('')
  const [announcement, setAnnouncement] = useState('')
  useEffect(() => {
    active.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [selected, byId])

  function move(from: string, to: string) {
    if (!from || !to || from === to) return
    onMove(from, to)
    setAnnouncement(byId[from].benchmarkName + ' moved to position ' + (ids.indexOf(to) + 1) + ' of ' + ids.length)
  }

  const movable = ids.length > 1
  const item = 'flex shrink-0 items-center gap-1.5 rounded-lg px-2 py-1.5 font-semibold text-secondary hover:bg-hover hover:text-primary aria-[current=page]:bg-surface-3 aria-[current=page]:text-accent-light'
  return <nav aria-label="Pinned benchmarks" className="flex min-w-0 flex-1 items-center gap-2 text-sm">
    <button type="button" aria-label="Explore" title="Explore benchmarks" aria-current={!selected ? 'page' : undefined} className={item} onClick={onExplore}>
      <LayoutGrid size={16} />
    </button>
    <span aria-hidden className="h-5 w-px shrink-0 bg-[var(--border-secondary)]" />
    {selected && !ids.includes(selected) && <h1 className="max-w-[45%] shrink-0 truncate px-2 text-base font-semibold" title={byId[selected]?.benchmarkName}>
      {byId[selected]?.benchmarkName ?? selected}
    </h1>}
    <div className="flex min-w-0 gap-1 overflow-x-auto">
      {ids.map((id, index) => {
        const title = byId[id].benchmarkName
        return <button key={id} type="button" ref={id === selected ? active : undefined}
          title={title} aria-current={selected === id ? 'page' : undefined}
          aria-describedby={movable ? 'pin-instructions' : undefined}
          aria-keyshortcuts={movable ? 'Alt+ArrowLeft Alt+ArrowRight' : undefined}
          draggable={movable}
          className={item + (over === id && dragging !== id ? ' ring-1 ring-inset ring-[var(--shell-accent)]' : '')}
          onClick={() => onOpen(id)}
          onKeyDown={event => {
            if (!event.altKey || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return
            event.preventDefault()
            move(id, ids[index + (event.key === 'ArrowLeft' ? -1 : 1)])
            const button = event.currentTarget
            requestAnimationFrame(() => button.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }))
          }}
          onDragStart={event => {
            event.dataTransfer.effectAllowed = 'move'
            event.dataTransfer.setData('text/plain', id)
            setDragging(id)
          }}
          onDragOver={event => {
            if (!dragging) return
            event.preventDefault()
            setOver(id)
          }}
          onDrop={event => {
            event.preventDefault()
            move(dragging, id)
            setDragging('')
            setOver('')
          }}
          onDragEnd={() => { setDragging(''); setOver('') }}>
          {movable && <span title="Drag to reorder or use Alt + ← / →" className="cursor-grab opacity-60"><GripVertical aria-hidden size={14} /></span>}
          <span className="max-w-64 truncate">{title}</span>
        </button>
      })}
    </div>
    {selected && ids.includes(selected) && <h1 className="sr-only">{byId[selected].benchmarkName}</h1>}
    <span id="pin-instructions" className="sr-only">Drag or press Alt and the left or right arrow to reorder pins.</span>
    <span className="sr-only" aria-live="polite">{announcement}</span>
  </nav>
}
