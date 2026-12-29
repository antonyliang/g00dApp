// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { ListDetail } from './ListDetail'

vi.mock('react-virtualized', async importOriginal => ({
  ...await importOriginal<typeof import('react-virtualized')>(),
  AutoSizer: ({ children }: { children: (size: { width: number }) => ReactNode }) => children({ width: 950 }),
}))

afterEach(cleanup)

const results = (id: string, count: number) => <ListDetail id={id} title="Scenarios" filterKey="all" search="" onSearch={vi.fn()} filters={null}
  items={Array.from({ length: count }, (_, i) => i)} renderItem={i => <button key={i}>{i}</button>}
  emptyPlaceholder="No matches" detailHeader="Selected" detail="Chart" />

it('shows four results in a single column and virtualizes long lists', () => {
  render(results('long', 300))
  const list = within(screen.getByRole('navigation'))
  const rows = list.getAllByRole('gridcell')
  expect(rows.slice(0, 4).map(row => within(row).getByRole('button').textContent)).toEqual(['0', '1', '2', '3'])
  expect(list.queryByText('299')).toBeNull()
  expect(list.getByRole('grid').style.height).toBe('144px')
})

it('shrinks for short lists and leaves the chart open when collapsed or empty', () => {
  const view = render(results('short', 2))
  expect(screen.getByRole('grid').style.height).toBe('72px')
  fireEvent.click(screen.getByRole('button', { name: 'Scenarios (2)' }))
  expect(screen.queryByRole('navigation')).toBeNull()
  expect(screen.getByText('Chart')).toBeTruthy()
  view.unmount()
  render(results('short', 0))
  expect(screen.queryByRole('navigation')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Scenarios (0)' }))
  expect(screen.getByText('No matches')).toBeTruthy()
  expect(screen.getByText('Chart')).toBeTruthy()
})
