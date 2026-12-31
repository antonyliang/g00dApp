export function getCssVar(name: string, fallback: string): string {
  if (typeof window === 'undefined' || typeof document === 'undefined') return fallback
  try {
    const css = getComputedStyle(document.documentElement)
    const val = css.getPropertyValue(name)?.trim()
    return val || fallback
  } catch {
    return fallback
  }
}

function parseColor(c: string): [number, number, number] | null {
  if (!c) return null
  const s = c.trim()
  // hex
  if (s.startsWith('#')) {
    const hex = s.slice(1)
    if (hex.length === 3) {
      const r = parseInt(hex[0] + hex[0], 16)
      const g = parseInt(hex[1] + hex[1], 16)
      const b = parseInt(hex[2] + hex[2], 16)
      return [r, g, b]
    }
    if (hex.length === 6) {
      const r = parseInt(hex.slice(0, 2), 16)
      const g = parseInt(hex.slice(2, 4), 16)
      const b = parseInt(hex.slice(4, 6), 16)
      if ([r, g, b].every(v => Number.isFinite(v))) return [r, g, b]
    }
  }
  // rgb / rgba
  const m = s.match(/rgba?\(([^)]+)\)/i)
  if (m) {
    const parts = m[1].split(',').map(p => parseFloat(p.trim())).filter(v => !Number.isNaN(v))
    if (parts.length >= 3) return [parts[0], parts[1], parts[2]] as [number, number, number]
  }
  return null
}

export function colorWithAlpha(color: string, alpha: number, fallback: string): string {
  const rgb = parseColor(color) || parseColor(fallback)
  if (!rgb) return fallback
  const [r, g, b] = rgb
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha))})`
}

export function cssColorToRGB(color: string, fallback: [number, number, number]): [number, number, number] {
  const parsed = parseColor(color)
  if (parsed) return parsed
  return fallback
}
