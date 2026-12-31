// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { VirtualizedList } from './VirtualizedList'

// jsdom has no layout, so give the list a size.
vi.mock('react-virtualized', async importOriginal => ({
  ...await importOriginal<typeof import('react-virtualized')>(),
  AutoSizer: ({ children }: { children: (size: { width: number; height: number }) => ReactNode }) => children({ width: 500, height: 200 }),
}))

afterEach(cleanup)

const list = (items: string[]) => <VirtualizedList items={items} rowHeight={40} getKey={item => item}
  renderItem={item => <span data-testid="row">{item}</span>} />
const rows = () => screen.getAllByTestId('row').map(row => row.textContent)

it('stacks fixed-height rows and follows reordering and filtering', () => {
  const view = render(list(['Air', 'Pasu']))
  const row = screen.getByText('Pasu').closest<HTMLElement>('[style*="top"]')!
  expect([row.style.top, row.style.height]).toEqual(['40px', '40px'])
  view.rerender(list(['Pasu', 'Air']))
  expect(rows()).toEqual(['Pasu', 'Air'])
  view.rerender(list(['Air']))
  expect(rows()).toEqual(['Air'])
})

it('renders only the rows near the viewport', () => {
  render(list(Array.from({ length: 500 }, (_, i) => `Scenario ${i}`)))
  expect(rows().length).toBeLessThan(20)
})
