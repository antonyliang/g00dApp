// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { ScoreTrend } from './ScoreTrend'

afterEach(cleanup)

const props = { targets: [], preview: null, thresholdRatio: 0.95, personalBest: null }

it('numbers the visible plays across the whole scenario history and shows sensitivity on hover', () => {
  const runs = Array.from({ length: 40 }, (_, ts) => ({ ts, score: 100, cm360: 32.5 })).reverse()
  render(<ScoreTrend {...props} runs={runs} />)
  const chart = within(screen.getByRole('figure'))
  expect(chart.getByText('Play #')).toBeTruthy()
  expect(chart.queryByText('20')).toBeNull()
  expect(chart.getByText('21')).toBeTruthy()
  expect(chart.getByText('40')).toBeTruthy()
  expect(chart.queryByText(/cm\/360/)).toBeNull()
  fireEvent.mouseEnter(chart.getByRole('img', { name: 'Run 40, score 100, 32.5 cm/360' }))
  expect(chart.getByText(/Play #40 .*32.5 cm\/360/)).toBeTruthy()
})

it('labels plays even when sensitivity is unavailable', () => {
  render(<ScoreTrend {...props} runs={[{ ts: 1, score: 100, cm360: null }]} />)
  expect(screen.getByText('Play #')).toBeTruthy()
  expect(screen.getByText('1')).toBeTruthy()
  fireEvent.focus(screen.getByRole('img', { name: 'Run 1, score 100' }))
  expect(screen.getByText(/Play #1 .*100$/)).toBeTruthy()
  expect(screen.queryByText(/cm\/360/)).toBeNull()
})
