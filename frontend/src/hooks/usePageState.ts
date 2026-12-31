import { useLocation } from 'react-router-dom'
import { useUIState, type UIStateOptions } from './useUIState'

// Persist UI state per page automatically by keying off the current route path.
// - scope 'path' (default): state is scoped to pathname only (e.g., '/benchmarks')
// - scope 'global': no route scoping; behaves like useUIState for global prefs
export function usePageState<T>(subKey: string, initial: T, opts?: UIStateOptions & { scope?: 'path' | 'global' }) {
  const loc = useLocation()
  const scope = opts?.scope ?? 'path'
  const base = scope === 'global' ? 'global' : loc.pathname
  const key = `page:${base}:${subKey}`
  return useUIState<T>(key, initial, opts)
}
