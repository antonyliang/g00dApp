// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it } from 'vitest'
import { SummaryStats } from './SummaryStats'

afterEach(cleanup)

const deltas = (acc: number[]) => {
  render(
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <SummaryStats storageKeyPrefix="test" score={[110, 100]} acc={acc} ttk={[0.2, 0.25]} />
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
