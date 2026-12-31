import type { Key, ReactNode } from 'react'
import { AutoSizer, List } from 'react-virtualized'

type VirtualizedListProps<T> = {
  items: T[]
  renderItem: (item: T) => ReactNode
  getKey: (item: T) => Key
  rowHeight: number
}

export function VirtualizedList<T>({ items, renderItem, getKey, rowHeight }: VirtualizedListProps<T>) {
  return (
    <AutoSizer>
      {({ width, height }) => (
        <List
          width={width}
          height={height}
          rowCount={items.length}
          overscanRowCount={6}
          rowHeight={rowHeight}
          rowRenderer={({ index, style }) => (
            <div key={getKey(items[index])} style={style} className="pb-2 first:pt-2">
              <div className="px-2">{renderItem(items[index])}</div>
            </div>
          )}
          style={{ outline: 'none' }}
        />
      )}
    </AutoSizer>
  )
}
