import { Chart, type BarElement } from 'chart.js/auto'
import { renderToStaticMarkup } from 'react-dom/server'
import { Scatter } from 'react-chartjs-2'
import { expect, it, vi } from 'vitest'
import { NOW, run } from '../../lib/analysis/testFixtures'
import { PerformanceVsSensChart } from './PerformanceVsSensChart'

vi.mock('react-chartjs-2', () => ({ Scatter: vi.fn(() => null) }))
vi.mock('../../hooks/usePageState', () => ({ usePageState: (_key: string, initial: unknown) => [initial, vi.fn()] }))
vi.mock('../shared/Dropdown', () => ({ Dropdown: () => null }))

function renderChart(items: ReturnType<typeof run>[], family?: string) {
  renderToStaticMarkup(<PerformanceVsSensChart items={items} scenarioName="A" />)
  const { data, options, plugins } = vi.mocked(Scatter).mock.lastCall![0]
  const ownerDocument = family ? { defaultView: { getComputedStyle: () => ({ fontFamily: family }) } } : undefined
  const canvas = { width: 850, height: 250, ownerDocument, getContext: () => context }
  const context = new Proxy({ canvas, measureText: (text: string) => ({ width: text.length * 8 }) }, {
    get: (target, key) => Reflect.get(target, key) ?? (() => {}),
  })
  return new Chart(canvas as unknown as HTMLCanvasElement, { type: 'scatter', data, options, plugins })
}

it('keeps distant bars visible and exposes per-sensitivity counts in the tooltip', () => {
  const chart = renderChart([
    run(20, NOW, 'A', { 'cm/360': 10 }),
    run(15, NOW, 'A', { 'cm/360': 10.014 }),
    run(12, NOW, 'A', { 'cm/360': 90 }),
    run(NaN, NOW, 'A', { 'cm/360': 90 }),
  ])
  try {
    const bars = chart.getDatasetMeta(0).data as BarElement[]
    const [first, nearby, distant] = bars
    expect(first.getProps(['width']).width).toBeGreaterThanOrEqual(1)
    expect(nearby.getProps(['width']).width).toBeLessThan(distant.getProps(['width']).width)
    expect(chart.getDatasetMeta(0).yAxisID).toBe('yCount')
    expect(chart.getDatasetMeta(1).yAxisID).toBe('y')

    chart.tooltip?.setActiveElements([{ datasetIndex: 0, index: 2 }], distant.getCenterPoint())
    expect(chart.tooltip?.body.map(({ lines }) => lines)).toEqual([['cm/360: 90', 'Runs: 2']])
  } finally {
    chart.destroy()
  }
})

it('targets short bars from above and keeps counts visible on individual runs', () => {
  const chart = renderChart([
    run(20, NOW, 'A', { 'cm/360': 20.004 }),
    run(NaN, NOW, 'A', { 'cm/360': 20 }),
    run(10, NOW, 'A', { 'cm/360': 30 }),
    ...Array.from({ length: 60 }, () => run(15, NOW, 'A', { 'cm/360': 31 })),
  ])
  try {
    const hitsAt = (x: number, y: number) => {
      const event = Object.assign(new Event('mousemove'), { native: null, x, y })
      const options = chart.options.interaction!
      return chart.getElementsAtEventForMode(event, options.mode!, options, false)
    }
    const hover = (x: number, y: number) => {
      chart.tooltip?.setActiveElements(hitsAt(x, y), { x, y })
      return chart.tooltip?.body.map(({ lines }) => lines)
    }
    const [first, short] = chart.getDatasetMeta(0).data as BarElement[]
    const midY = chart.scales.y.getPixelForValue(15)
    expect(hover(short.x + 2, midY)).toEqual([['cm/360: 30', 'Runs: 1']])
    expect(hover(first.x, midY)).toEqual([['cm/360: 20', 'Runs: 2']])
    const point = chart.getDatasetMeta(1).data[0]
    expect(hover(point.x, point.y)).toEqual([['cm/360: 20', 'Score: 20', 'Runs: 2']])
    expect(hitsAt(chart.chartArea.left - 5, midY)).toEqual([])
  } finally {
    chart.destroy()
  }
})

it('uses the current workspace typeface for chart labels when opening a view', () => {
  const original = Chart.defaults.font.family
  try {
    for (const family of ['Montserrat', 'JetBrains Mono']) {
      const chart = renderChart([run(15, NOW, 'A', { 'cm/360': 30 })], family)
      try {
        expect(chart.options.font?.family).toBe(family)
      } finally {
        chart.destroy()
      }
    }
  } finally {
    Chart.defaults.font.family = original
  }
})
