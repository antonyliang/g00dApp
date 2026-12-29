import { Pin } from 'lucide-react'

type Props = {
  name: string
  pinned: boolean
  onToggle: () => void
}

export function PinBenchmark({ name, pinned, onToggle }: Props) {
  return (
    <button
      type="button"
      title={pinned ? 'Unpin from benchmark tabs' : 'Pin to benchmark tabs'}
      aria-label={`${pinned ? 'Unpin' : 'Pin'} ${name}`}
      aria-pressed={pinned}
      onClick={event => { event.stopPropagation(); onToggle() }}
      className={`inline-flex items-center justify-center rounded p-1.5 hover:bg-hover hover:text-accent ${pinned ? 'text-accent' : 'text-secondary'}`}
    >
      <Pin size={16} fill={pinned ? 'currentColor' : 'none'} />
    </button>
  )
}
