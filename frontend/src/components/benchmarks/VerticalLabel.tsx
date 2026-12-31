const ROTATED = { writingMode: 'vertical-rl', transform: 'rotate(180deg)' } as const

type VerticalLabelProps = {
  name?: string
  color?: string
  /** Blur radius of a halo in the label's color. Glowing labels also keep more of that color. */
  glow?: number
  /** Shown when there is no name. */
  placeholder?: string
}

/** A category or group name running up the side of its rows. */
export function VerticalLabel({ name, color, glow, placeholder }: VerticalLabelProps) {
  if (!name) return <span className="text-secondary text-[10px]" style={ROTATED}>{placeholder}</span>
  return (
    <span className="font-bold tracking-wide text-[11px]" style={{
      ...ROTATED,
      color: color ? `color-mix(in srgb, ${color}${glow ? ' 85%' : ''}, white)` : 'var(--text-primary)',
      textShadow: glow ? `0 0 ${glow}px ${color || 'var(--text-primary)'}` : undefined,
    }}>
      {name}
    </span>
  )
}
