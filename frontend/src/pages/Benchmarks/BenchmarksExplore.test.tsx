// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { BenchmarksExplore } from './BenchmarksExplore'
import type { BenchmarkListItem } from '../../types/domain'
let route = 0
const page = ({ catalog, favorites = [] }: { catalog: BenchmarkListItem[], favorites?: string[] }) =>
  render(
    <MemoryRouter initialEntries={[`/benchmark-regression-${route++}`]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <BenchmarksExplore items={catalog} favorites={favorites} loading={false} onToggleFav={vi.fn()} onOpen={vi.fn()} />
    </MemoryRouter>,
  )
beforeEach(() => { localStorage.clear() })
afterEach(cleanup)

it('orders numbered titles by number rather than character by character', () => {
  const catalog = ['Series S10', 'Series S2', 'Series S1'].map((title, i) => ({ id: `T-${i}`, title, abbreviation: 'T' }))
  page({ catalog })
  expect(screen.getAllByText(/^Series S\d+$/).map(node => node.textContent)).toEqual(['Series S1', 'Series S2', 'Series S10'])
})

it('lists benchmarks alphabetically with search and favorites despite saved grouping and sort settings', () => {
  const catalog = [
    { id: 'VT-Zebra', title: 'Zebra Tracking', abbreviation: 'VT', dateAdded: '2026-03-01' },
    { id: 'AOI-Delta', title: 'Delta Tracking', abbreviation: 'AOI', dateAdded: '2026-02-01' },
    { id: 'T-Beta', title: 'Beta Clicking', abbreviation: 'T', dateAdded: '2026-01-01' },
    { id: 'T-Alpha', title: 'Alpha Tracking', abbreviation: 'T', dateAdded: '2025-12-01' },
  ]
  const key = `page:/benchmark-regression-${route}:explore`
  localStorage.setItem(`${key}:groupBy`, JSON.stringify('category'))
  localStorage.setItem(`${key}:sortBy`, JSON.stringify('date'))
  localStorage.setItem('explore:collapsedGroups', JSON.stringify({ 'Aim Groups': true }))
  page({ catalog, favorites: ['VT-Zebra', 'T-Alpha'] })

  const titles = () => screen.getAllByText(/^(?:Zebra|Delta|Beta|Alpha) (?:Tracking|Clicking)$/).map(node => node.textContent)
  expect(titles()).toEqual(['Alpha Tracking', 'Beta Clicking', 'Delta Tracking', 'Zebra Tracking'])
  expect(screen.queryByRole('button', { name: /^(Group|Sort):/ })).toBeNull()

  fireEvent.change(screen.getByPlaceholderText('Search...'), { target: { value: 'tracking' } })
  expect(titles()).toEqual(['Alpha Tracking', 'Delta Tracking', 'Zebra Tracking'])

  fireEvent.click(screen.getByRole('button', { name: 'All' }))
  expect(titles()).toEqual(['Alpha Tracking', 'Zebra Tracking'])
})
