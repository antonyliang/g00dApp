// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { BenchmarksPage } from './index'

const catalog = ['Clicking', 'Tracking', 'Other'].map((benchmarkName, index) => ({
  benchmarkName, abbreviation: 'VT', color: '', rankCalculation: '', spreadsheetURL: '',
  difficulties: [{ difficultyName: 'Novice', kovaaksBenchmarkId: index + 1, sharecode: '' }],
}))

const saveFavorites = vi.fn()
vi.mock('../../lib/internal', () => ({
  getBenchmarks: async () => catalog,
  getFavoriteBenchmarks: async () => ['VT-Tracking'],
  setFavoriteBenchmarks: (...args: unknown[]) => saveFavorites(...args),
  getBenchmarkProgress: async () => { throw new Error('No progress yet') },
}))
vi.mock('../../../wailsjs/runtime', () => ({ EventsOn: () => () => {} }))

afterEach(cleanup)

it('switches pinned benchmarks independently of favorites, retains filters, and unpins without closing', async () => {
  localStorage.setItem('benchmarks:pinned', JSON.stringify(['missing', 'VT-Clicking']))
  const show = () => render(
    <MemoryRouter initialEntries={['/benchmarks']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <BenchmarksPage />
    </MemoryRouter>,
  )
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

  show()
  await screen.findByText('Tracking')
  expect(screen.queryByText('missing')).toBeNull()
  click('Pin Tracking')
  expect(JSON.parse(localStorage.getItem('benchmarks:pinned')!)).toEqual(['missing', 'VT-Clicking', 'VT-Tracking'])
  const clickingPin = screen.getByRole('button', { name: 'Clicking' })
  const trackingPin = screen.getByRole('button', { name: 'Tracking' })
  const dataTransfer = { setData: vi.fn(), effectAllowed: '' }
  fireEvent.dragStart(trackingPin, { dataTransfer })
  fireEvent.dragOver(clickingPin, { dataTransfer })
  fireEvent.drop(clickingPin, { dataTransfer })
  expect(JSON.parse(localStorage.getItem('benchmarks:pinned')!)).toEqual(['missing', 'VT-Tracking', 'VT-Clicking'])
  fireEvent.keyDown(trackingPin, { key: 'ArrowRight', altKey: true })
  expect(JSON.parse(localStorage.getItem('benchmarks:pinned')!)).toEqual(['missing', 'VT-Clicking', 'VT-Tracking'])
  expect(screen.getByRole('button', { name: 'Explore' }).getAttribute('aria-current')).toBe('page')
  fireEvent.change(screen.getByPlaceholderText('Search...'), { target: { value: 'track' } })
  click('All')

  expect(screen.getByRole('button', { name: 'Clicking' }).title).toBe('Clicking')
  click('Clicking')
  expect(await screen.findByRole('heading', { name: 'Clicking' })).toBeTruthy()
  click('Tracking')
  expect(await screen.findByRole('heading', { name: 'Tracking' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Tracking' }).getAttribute('aria-current')).toBe('page')

  cleanup()
  show()
  await screen.findByRole('heading', { name: 'Tracking' })
  click('Unpin Tracking')
  expect(screen.queryByRole('button', { name: 'Tracking' })).toBeNull()
  expect(screen.getByRole('heading', { name: 'Tracking' })).toBeTruthy()
  expect(saveFavorites).not.toHaveBeenCalled()

  click('Explore')
  expect(await screen.findByDisplayValue('track')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Favorites' })).toBeTruthy()
  expect(screen.getByText('Tracking')).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Unpin Clicking' })).toBeNull()
  expect(screen.getByRole('button', { name: 'Clicking' })).toBeTruthy()
})
