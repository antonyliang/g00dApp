// @vitest-environment jsdom
import { Chart, LineElement } from 'chart.js'
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { RatingChart } from './RatingChart'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function renderChart(ratings: number[], calibrationDate?: string) {
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  const fillText = vi.fn()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
    return new Proxy({ canvas: this, fillText, measureText: (text: string) => ({ width: text.length * 8 }) }, {
      get: (target, key) => Reflect.get(target, key) ?? (() => {}),
    }) as unknown as CanvasRenderingContext2D
  })
  const days = ratings.map((rating, i) => ({
    date: new Date(Date.UTC(2025, 11, 31 + i)).toISOString().slice(0, 10), rating,
  }))
  const { container } = render(<RatingChart days={days} calibrationDate={calibrationDate} />)
  const chart = Chart.getChart(container.querySelector('canvas')!)!
  chart.resize(720, 350)
  chart.update()
  return { chart, fillText }
}

function hover(chart: Chart, index: number, y: number) {
  chart.setActiveElements([{ datasetIndex: 0, index }])
  act(() => {
    chart.notifyPlugins('afterEvent', { event: { type: 'mousemove', x: 200, y }, inChartArea: true })
  })
  return screen.getByRole('tooltip')
}

it('explains each date relative to the first visible day, including across a year boundary', () => {
  const { chart } = renderChart([1220, 1260, 1200])
  const tip = hover(chart, 1, 250)
  expect(tip.textContent).toContain('Jan 1, 2026')
  expect(tip.textContent).toContain('Provisional Aim Rating 1,260')
  expect(tip.textContent).toContain('+40')
  expect(tip.textContent).toContain('+2.81%')
  expect(tip.textContent).toContain('Dec 31, 2025')
  expect(parseFloat(tip.style.top)).toBeGreaterThan(250)
  const next = hover(chart, 2, 10)
  expect(next.textContent).toContain('−1.38%')
  expect(parseFloat(next.style.top)).toBeGreaterThan(chart.getDatasetMeta(0).data[2].y)
  act(() => { chart.notifyPlugins('afterEvent', { event: { type: 'mouseout' }, inChartArea: false }) })
  expect(screen.queryByRole('tooltip')).toBeNull()
})

it('marks the transition from provisional to calibrated history', () => {
  const { chart, fillText } = renderChart([950, 1000, 1030], '2026-01-01')
  const label = fillText.mock.calls.find(([text]) => text === 'Calibrated')
  expect(Math.abs(label?.[1] - chart.scales.x.getPixelForValue(1))).toBeLessThan(10)
  const line = chart.getDatasetMeta(0).dataset as LineElement
  expect(line.segments).toMatchObject([
    { start: 0, end: 1, style: { borderDash: [expect.any(Number), expect.any(Number)] } },
    { start: 1, end: 2, style: { borderDash: [] } },
  ])
  expect(hover(chart, 0, 30).textContent).toContain('Provisional')
  expect(hover(chart, 1, 30).textContent).toContain('Calibrated')
  expect(hover(chart, 2, 30).textContent).not.toContain('Provisional')
})

it.each([1, 14, 750])('keeps a flat rating visible over %i days', count => {
  const { chart, fillText } = renderChart(Array(count).fill(1000), '2025-12-01')
  expect(fillText.mock.calls.some(([label]) => label === 'Calibrated')).toBe(false)
  const { x, y } = chart.scales
  expect(y.min).toBeLessThan(1000)
  expect(y.max).toBeGreaterThan(1000)
  expect(y.max - y.min).toBeLessThan(10)
  expect(x.ticks.length).toBeLessThanOrEqual(9)
  const last = chart.getDatasetMeta(0).data[count - 1]
  expect(last.options.radius).toBeGreaterThan(0)
})
