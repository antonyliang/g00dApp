// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { BenchmarkProgress } from './BenchmarkProgress'

vi.mock('../../lib/internal', () => ({
  getScenarioPlayCounts: async () => ({}),
  getSettings: async () => ({ scenarioNotes: {} }),
}))
vi.mock('../../../wailsjs/runtime', () => ({ EventsOn: () => () => {} }))

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  Reflect.deleteProperty(document, 'fonts')
  localStorage.clear()
})

async function openTable(id: number) {
  const progress = {
    overallRank: 0, benchmarkProgress: 0, ranks: [{ name: 'Gold', color: '#fc0' }],
    categories: ['Tracking', 'Clicking'].map((name, i) => ({
      name, groups: [{ scenarios: [{ name: i ? 'Wide' : 'Longer string', score: 100, scenarioRank: 0, thresholds: [0, 200] }] }],
    })),
  }
  const standing = { rank: 0, label: 'Unranked', complete: false, supported: true, energy: null, next: null }
  await act(async () => {
    render(
      <MemoryRouter initialEntries={['/benchmarks']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <BenchmarkProgress progress={progress} standing={standing} benchmarkId={id} />
      </MemoryRouter>,
    )
  })
}

it('fits the widest rendered label, persists a manual width per difficulty, and can return to automatic sizing', async () => {
  const fonts = new EventTarget()
  Object.defineProperty(document, 'fonts', { configurable: true, value: fonts })
  let wide = 310
  vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockImplementation(function (this: Element) {
    return this.textContent === 'Wide' ? wide : 170
  })
  const handle = () => screen.getByRole('separator', { name: 'Resize scenario column' })
  const width = () => parseFloat(handle().parentElement!.style.width)
  await openTable(101)
  expect(width()).toBeGreaterThanOrEqual(wide)
  wide = 340
  act(() => { fonts.dispatchEvent(new Event('loadingdone')) })
  expect(width()).toBeGreaterThanOrEqual(wide)
  const fitted = width()
  fireEvent.mouseDown(handle(), { clientX: 200 })
  fireEvent.mouseMove(window, { clientX: 100 })
  fireEvent.mouseUp(window)
  expect(width()).toBe(fitted - 100)
  expect(localStorage.getItem('benchmark:101:scenarioWidth')).toBe(String(fitted - 100))
  cleanup()
  await openTable(102)
  expect(width()).toBe(fitted)
  cleanup()
  await openTable(101)
  expect(width()).toBe(fitted - 100)
  fireEvent.doubleClick(handle())
  expect(width()).toBe(fitted)
})

it('keeps notes in the scenario context menu without a column, compact toggle, or info popup', async () => {
  await openTable(103)
  expect(screen.queryByTitle('Benchmark information')).toBeNull()
  expect(screen.queryByText('Compact mode')).toBeNull()
  expect(screen.queryByRole('button', { name: /^Notes for / })).toBeNull()
  fireEvent.contextMenu(screen.getByRole('button', { name: 'Wide' }))
  fireEvent.click(screen.getByText('Notes & Sensitivity'))
  expect(screen.getByRole('dialog')).toBeTruthy()
})
