// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it } from 'vitest'
import { SummaryStats } from './SummaryStats'

afterEach(cleanup)

const deltas = (acc: number[], others?: number[]) => {
  render(
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <SummaryStats storageKeyPrefix="test" score={others ?? [110, 100]} acc={acc} ttk={others ?? [0.2, 0.25]} />
    </MemoryRouter>,
  )
  return screen.getAllByLabelText(/^Change vs first/).map(el => el.getAttribute('aria-label')?.replace('Change vs first: ', ''))
}

it('shows an accuracy change below one point at its real size', () => {
  expect(deltas([80.9, 80.5])).toEqual(['+10', '+0.4%', '-0.05s'])
  expect(screen.getByText('80.9%')).toBeTruthy()
})

it('shows larger changes and very low accuracy as percentages too', () => {
  expect(deltas([0.8, 5.8])[1]).toBe('-5.0%')
  expect(screen.getByText('0.8%')).toBeTruthy()
})

// The first and last windows hold one play each here, so both changes are zero.
it.each([
  ['rising', [10, 12, 8, 10], '▲'],
  ['falling', [10, 8, 12, 10], '▼'],
  ['rising with a missing value', [10, 12, NaN, 10], '▲'],
  ['flat', [10, 10, 10, 10], '▲'],
])('points the arrow along the overall trend when the ends match: %s', (_name, values, arrow) => {
  deltas(values, values)
  const [scoreChange, , ttkChange] = screen.getAllByLabelText(/^Change vs first/)
  expect(scoreChange.textContent).toBe(`${arrow}+0`)
  expect(ttkChange.querySelector<HTMLElement>('[aria-hidden]')!.style.color)
    .toBe(arrow === '▲' ? 'var(--error)' : 'var(--success)')
})
