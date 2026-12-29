// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { VirtualizedList } from './VirtualizedList'

// jsdom has no layout. This adapter measures an explicit item height while retaining
// the library's index cache contract, so stale measurements affect rendered positions.
vi.mock('react-virtualized', async () => {
  const React = await import('react')
  class CellMeasurerCache {
    heights = new Map<number, number>()
    constructor(private options: { defaultHeight: number }) {}
    clearAll() { this.heights.clear() }
    rowHeight = ({ index }: { index: number }) => this.heights.get(index) ?? this.options.defaultHeight
  }
  class List extends React.Component<any, { revision: number }> {
    state = { revision: 0 }
    recomputeRowHeights = () => this.setState(({ revision }) => ({ revision: revision + 1 }))
    render() {
      let top = 0
      const rows = Array.from({ length: this.props.rowCount }, (_, index) => {
        const height = typeof this.props.rowHeight === 'number' ? this.props.rowHeight : this.props.rowHeight({ index })
        const style = { position: 'absolute' as const, top, height }
        top += height
        return <div key={index} data-testid={`row-${index}`} style={style}>
          {this.props.rowRenderer({ index, key: String(index), parent: this, style })}
        </div>
      })
      return <div>{rows}</div>
    }
  }
  function CellMeasurer({ cache, rowIndex, parent, children }: any) {
    const ref = React.useRef<HTMLDivElement>(null)
    const measure = () => {
      const height = Number(ref.current?.querySelector('[data-height]')?.getAttribute('data-height'))
      if (cache.heights.get(rowIndex) !== height) {
        cache.heights.set(rowIndex, height)
        parent.recomputeRowHeights()
      }
    }
    React.useLayoutEffect(() => { if (!cache.heights.has(rowIndex)) measure() })
    return <div ref={ref}>{children({ measure })}</div>
  }
  return { CellMeasurerCache, CellMeasurer, List, AutoSizer: ({ children }: any) => children({ width: 500, height: 500 }) }
})

afterEach(cleanup)
type Item = { id: string; label: string; height: number }
const renderItem = (item: Item) => <div data-height={item.height}>{item.label}</div>
const props = (items: Item[]) => ({ items, renderItem, getKey: (item: Item) => item.id })
const tall: Item = { id: 'tall', label: 'Long wrapped session name', height: 120 }
const short: Item = { id: 'short', label: 'Short', height: 40 }

describe('VirtualizedList dynamic measurements', () => {
  it('remeasures unequal-height items after reorder and filtering without a resize', () => {
    const view = render(<VirtualizedList {...props([tall, short])} />)
    expect(screen.getByTestId('row-0').style.height).toBe('120px')
    expect(screen.getByTestId('row-1').style.top).toBe('120px')
    view.rerender(<VirtualizedList {...props([short, tall])} />)
    expect(screen.getByTestId('row-0').style.height).toBe('40px')
    expect(screen.getByTestId('row-1').style.top).toBe('40px')
    expect(screen.getByTestId('row-1').textContent).toBe(tall.label)
    view.rerender(<VirtualizedList {...props([tall])} />)
    expect(screen.getByTestId('row-0').style.height).toBe('120px')
    expect(screen.queryByTestId('row-1')).toBeNull()
  })

  it('remeasures edited content and inserted rows with stable item identities', () => {
    const view = render(<VirtualizedList {...props([short])} />)
    view.rerender(<VirtualizedList {...props([{ ...short, label: 'Edited longer name', height: 90 }])} />)
    expect(screen.getByTestId('row-0').style.height).toBe('90px')
    view.rerender(<VirtualizedList {...props([tall, { ...short, height: 90 }])} />)
    expect(screen.getByTestId('row-0').style.height).toBe('120px')
    expect(screen.getByTestId('row-1').style.top).toBe('120px')
  })

  it('keeps an explicit fixed row height across changes', () => {
    const view = render(<VirtualizedList {...props([tall, short])} rowHeight={64} />)
    view.rerender(<VirtualizedList {...props([short, tall])} rowHeight={64} />)
    expect(screen.getByTestId('row-0').style.height).toBe('64px')
    expect(screen.getByTestId('row-1').style.top).toBe('64px')
  })
})
