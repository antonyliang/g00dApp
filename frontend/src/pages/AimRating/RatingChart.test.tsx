import { Chart, LineController, type PointElement } from 'chart.js'
import { renderToStaticMarkup } from 'react-dom/server'
import { Line } from 'react-chartjs-2'
import { expect, it, vi } from 'vitest'
import { RatingChart } from './RatingChart'

vi.mock('react-chartjs-2', () => ({ Line: vi.fn(() => null) }))
Chart.register(LineController)

function renderChart(ratings: number[]) {
  const days = ratings.map((rating, i) => ({
    date: new Date(Date.UTC(2025, 11, 31 + i)).toISOString().slice(0, 10), rating,
  }))
  renderToStaticMarkup(<RatingChart days={days} />)
  const { data, options } = vi.mocked(Line).mock.lastCall![0]
  const canvas = { width: 720, height: 220, getContext: () => context }
  const context = new Proxy({ canvas, measureText: (text: string) => ({ width: text.length * 8 }) }, {
    get: (target, key) => Reflect.get(target, key) ?? (() => {}),
  })
  return new Chart(canvas as unknown as HTMLCanvasElement, { type: 'line', data, options })
}

it('explains each date relative to the first visible day, including across a year boundary', () => {
  const chart = renderChart([1220, 1260, 1200])
  try {
    const points = chart.getDatasetMeta(0).data as PointElement[]
    chart.tooltip?.setActiveElements([{ datasetIndex: 0, index: 1 }], points[1].getCenterPoint())
    expect(chart.tooltip?.title).toEqual(['Jan 1, 2026'])
    const lines = chart.tooltip?.body[0].lines.join(' ')
    expect(lines).toContain('1,260')
    expect(lines).toContain('+40')
    expect(lines).toContain('+2.81%')
    expect(lines).toContain('Dec 31, 2025')
    chart.tooltip?.setActiveElements([{ datasetIndex: 0, index: 2 }], points[2].getCenterPoint())
    expect(chart.tooltip?.body[0].lines.join(' ')).toContain('−1.38%')
  } finally {
    chart.destroy()
  }
})

it.each([1, 14, 750])('keeps a flat rating visible over %i days', count => {
  const chart = renderChart(Array(count).fill(1000))
  try {
    const { x, y } = chart.scales
    expect(y.min).toBeLessThan(1000)
    expect(y.max).toBeGreaterThan(1000)
    expect(y.max - y.min).toBeLessThan(10)
    expect(x.ticks.length).toBeLessThanOrEqual(9)
    const last = chart.getDatasetMeta(0).data[count - 1]
    expect(last.options.radius).toBeGreaterThan(0)
  } finally {
    chart.destroy()
  }
})
