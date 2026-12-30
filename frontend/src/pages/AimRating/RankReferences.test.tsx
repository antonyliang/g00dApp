// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { RankReferences } from './RankReferences'

afterEach(cleanup)

it('compares the closest medians without assuming published rank order follows performance', () => {
  const { container, rerender } = render(<RankReferences rating={1211} />)
  const summary = container.querySelector('summary')!
  expect(summary.textContent).toContain('Master (1,216)')
  expect(summary.textContent).toContain('Lavender (1,212)')
  rerender(<RankReferences rating={1422} />)
  expect(summary.textContent).toContain('Nova (1,366)')
  expect(summary.textContent).toContain('Viscose S2 Above sampled ranges')
})

it('displays quartiles and sample sizes, including the actual Diamond median, without inventing missing ranks', () => {
  const { container } = render(<RankReferences rating={1000} />)
  fireEvent.click(container.querySelector('summary')!)
  expect(container.querySelector('details')!.open).toBe(true)
  const sample = screen.getByRole('row', { name: /Diamond/ })
  expect(within(sample).getByText('935–1,057')).toBeTruthy()
  expect(within(sample).getByText('1,006')).toBeTruthy()
  expect(within(sample).getByText('38')).toBeTruthy()
  expect(screen.queryByText('Platinum')).toBeNull()
  expect(screen.queryByText('Tricot')).toBeNull()
  expect(screen.getAllByText('1,000')[0].style.left).toBe('40%')
})

it.each([[420, 'Below'], [2140, 'Above']] as const)('keeps an outlying rating of %i off the plot', (rating, side) => {
  render(<RankReferences rating={rating} />)
  expect(screen.getAllByText(side + ' sampled ranges')).toHaveLength(2)
  expect(screen.getByText(/outside chart/)).toBeTruthy()
})
