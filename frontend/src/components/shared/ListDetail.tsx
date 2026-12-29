import { ChevronDown, Search } from 'lucide-react'
import type { ReactNode } from 'react'
import { AutoSizer, List } from 'react-virtualized'
import { useUIState } from '../../hooks/useUIState'
import { Input } from './Input'

type Props<T> = {
  id: string
  title: string
  search: string
  filterKey: string
  onSearch: (value: string) => void
  filters: ReactNode
  items: T[]
  renderItem: (item: T) => ReactNode
  emptyPlaceholder: ReactNode
  detailHeight?: 'fill' | 'content'
  detailHeader: ReactNode
  detail: ReactNode
}

const rowHeight = 36
const visibleRows = 4

type ResultRowProps = {
  label: string
  title?: string
  summary: string
  ago: string
  selected: boolean
  onSelect: () => void
}

export function ResultRow({ label, title, summary, ago, selected, onSelect }: ResultRowProps) {
  return (
    <button type="button" aria-pressed={selected} onClick={onSelect}
      className={`flex items-center gap-4 w-full h-full rounded-md px-3 text-left whitespace-nowrap text-xs tabular-nums ${selected ? 'bg-[var(--shell-bg)] text-[var(--shell-text)]' : 'text-secondary hover:bg-surface-3'}`}>
      <span className={`flex-1 truncate text-sm font-medium ${selected ? '' : 'text-primary'}`} title={title ?? label}>{label}</span>
      <span>{summary}</span>
      <span className="w-24 text-right">{ago}</span>
    </button>
  )
}

export function ListDetail<T>({
  id, title, search, filterKey, onSearch, filters, items, renderItem, emptyPlaceholder, detailHeader, detail, detailHeight = 'fill',
}: Props<T>) {
  const [collapsed, setCollapsed] = useUIState(`results:${id}:collapsed`, false)
  return (
    <div className="h-full min-w-0 flex flex-col gap-3">
      <section className="shrink-0 rounded-xl border border-primary bg-surface-2">
        <div className="flex flex-wrap items-center gap-3 px-3 py-2">
          <button type="button" aria-expanded={!collapsed} onClick={() => setCollapsed(!collapsed)}
            className="flex items-center gap-2 text-sm font-medium text-primary hover:text-accent">
            <ChevronDown size={16} className={collapsed ? '-rotate-90' : ''} />
            {title} ({items.length})
          </button>
          {!collapsed && <>
            <label className="flex-1 min-w-40">
              <span className="sr-only">Search {title.toLowerCase()}</span>
              <Input value={search} onChange={event => onSearch(event.target.value)}
                placeholder={`Search ${title.toLowerCase()}...`} icon={<Search size={14} />} fullWidth size="sm" />
            </label>
            {filters}
          </>}
        </div>
        {!collapsed && (
          <nav aria-label={`${title} results`} className="border-t border-primary px-2 pt-1">
            {items.length === 0 ? emptyPlaceholder : (
              <AutoSizer disableHeight>
                {({ width }) => (
                  <List
                    key={JSON.stringify([search, filterKey])}
                    width={width}
                    height={Math.min(items.length, visibleRows) * rowHeight}
                    rowHeight={rowHeight}
                    rowCount={items.length}
                    overscanRowCount={2}
                    rowRenderer={({ index, key, style }) => (
                      <div key={key} className="pb-0.5" style={style}>
                        {renderItem(items[index])}
                      </div>
                    )}
                  />
                )}
              </AutoSizer>
            )}
          </nav>
        )}
      </section>
      <section aria-label={`${title} details`} className={`min-h-0 flex flex-col rounded-xl border border-primary bg-surface-2 ${detailHeight === 'fill' ? 'grow' : ''}`}>
        {detailHeader && <div className="px-4 py-3 border-b border-primary shrink-0">{detailHeader}</div>}
        <div className="p-3 flex-auto min-h-0 overflow-y-auto">{detail}</div>
      </section>
    </div>
  )
}
