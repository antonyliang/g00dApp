import { Search, Star } from 'lucide-react';
import { useMemo, type ReactNode } from 'react';
import { BenchmarkCard } from '../../components/benchmarks/BenchmarkCard';
import { Input } from '../../components/shared/Input';
import { usePageState } from '../../hooks/usePageState';
import type { BenchmarkListItem } from '../../types/domain';

function useBenchmarkList(items: BenchmarkListItem[], favorites: string[]) {
  const [query, setQuery] = usePageState<string>('explore:query', '')
  const [showFavOnly, setShowFavOnly] = usePageState<boolean>('explore:showFavOnly', false)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    let list = items
    if (q) {
      list = list.filter(i =>
        i.title.toLowerCase().includes(q) ||
        i.abbreviation.toLowerCase().includes(q) ||
        (i.subtitle ?? '').toLowerCase().includes(q)
      )
    }
    if (showFavOnly) {
      list = list.filter(i => favorites.includes(i.id))
    }
    return list
  }, [items, query, showFavOnly, favorites])

  const sorted = useMemo(() => [...filtered].sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true })), [filtered])

  const getRandomId = () => {
    const list = filtered.length ? filtered : items
    if (list.length === 0) return null
    const r = list[Math.floor(Math.random() * list.length)]
    return r.id
  }

  return {
    query, setQuery,
    showFavOnly, setShowFavOnly,
    sorted,
    getRandomId,
  }
}

export function BenchmarksExplore({ navigation, items, favorites, loading, pinned = [], onTogglePin, onToggleFav, onOpen }: {
  navigation?: ReactNode;
  items: BenchmarkListItem[];
  favorites: string[];
  pinned?: string[];
  onTogglePin?: (id: string) => void;
  loading: boolean;
  onToggleFav: (id: string) => void;
  onOpen: (id: string) => void;
}) {
  const {
    query, setQuery,
    showFavOnly, setShowFavOnly,
    sorted,
    getRandomId,
  } = useBenchmarkList(items, favorites)

  const handleRandom = () => {
    const id = getRandomId()
    if (id) onOpen(id)
  }

  return (
    <div className="space-y-2 h-full px-4 pb-4 overflow-auto">
      <div className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 bg-surface py-3">
        {navigation || <h1 className="text-2xl font-semibold tracking-tight">Explore benchmarks</h1>}
        <div className="flex flex-wrap items-center gap-2">
          <Input
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search..."
            icon={<Search size={16} strokeWidth={1.5} />}
            className="w-32 sm:w-48 transition-all focus:w-64"
          />

          <button onClick={handleRandom} className="px-3 py-2 rounded bg-surface-2 border border-primary text-sm hover:bg-surface-3">Random</button>
          <button
            onClick={() => setShowFavOnly(!showFavOnly)}
            className={`px-3 py-2 rounded border text-sm flex items-center gap-2 focus:outline-none focus:ring-1 focus:ring-primary transition-colors ${showFavOnly ? 'bg-accent/20 border-accent text-accent hover:bg-accent/30' : 'bg-surface-2 border-primary text-primary hover:bg-surface-3 hover:text-accent'}`}
            title={showFavOnly ? 'Showing favorites' : 'Show all'}
          >
            <Star
              size={16}
              strokeWidth={1.5}
              fill={showFavOnly ? 'currentColor' : 'none'}
            />
            {showFavOnly ? 'Favorites' : 'All'}
          </button>
        </div>
      </div>

      <div className="space-y-6">
        {sorted.length > 0 ? (
          <div className="grid gap-3 grid-cols-1 md:grid-cols-2 xl:grid-cols-3">
            {sorted.map(b => (
              <BenchmarkCard
                key={b.id}
                id={b.id}
                title={b.title}
                abbreviation={b.abbreviation}
                color={b.color}
                pinned={pinned.includes(b.id)}
                onTogglePin={onTogglePin}
                isFavorite={favorites.includes(b.id)}
                onOpen={onOpen}
                onToggleFavorite={onToggleFav}
              />
            ))}
          </div>
        ) : (
          <div className="text-sm text-secondary">
            {loading ? 'Loading benchmarks…' : (
              showFavOnly ? (favorites.length ? 'No favorites match your filters.' : 'No favorites yet.') : (query ? 'No results.' : 'No benchmarks found.')
            )}
          </div>
        )}
      </div>
    </div>
  )
}
