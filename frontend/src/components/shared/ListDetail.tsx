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
  detailHeader: ReactNode
  detail: ReactNode
}

const rowHeight = 68

export function ListDetail<T>({
  id, title, search, filterKey, onSearch, filters, items, renderItem, emptyPlaceholder, detailHeader, detail,
}: Props<T>) {
  const [collapsed, setCollapsed] = useUIState(`results:${id}:collapsed`, false)
  return (
    <div className="h-full min-w-0 flex flex-col gap-3">
      <section className="shrink-0 rounded border border-primary bg-surface-2">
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
          <nav aria-label={`${title} results`} className="border-t border-primary px-2 pt-2">
            {items.length === 0 ? emptyPlaceholder : (
              <AutoSizer disableHeight>
                {({ width }) => {
                  const columns = Math.max(1, Math.floor(width / 290))
                  const rows = Math.ceil(items.length / columns)
                  return (
                    <List
                      key={JSON.stringify([columns, search, filterKey])}
                      width={width}
                      height={Math.min(rows, 2) * rowHeight}
                      rowHeight={rowHeight}
                      rowCount={rows}
                      overscanRowCount={2}
                      rowRenderer={({ index, key, style }) => (
                        <div key={key} className="grid gap-2 pb-2" style={{
                          ...style, gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
                        }}>
                          {items.slice(index * columns, (index + 1) * columns).map(renderItem)}
                        </div>
                      )}
                    />
                  )
                }}
              </AutoSizer>
            )}
          </nav>
        )}
      </section>
      <section aria-label={`${title} details`} className="flex-1 min-h-0 flex flex-col rounded border border-primary bg-surface-2">
        {detailHeader && <div className="px-3 py-2 border-b border-primary shrink-0">{detailHeader}</div>}
        <div className="p-3 flex-1 min-h-0 overflow-y-auto">{detail}</div>
      </section>
    </div>
  )
}
