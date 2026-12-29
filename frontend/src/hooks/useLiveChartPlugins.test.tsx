// @vitest-environment jsdom
import { cleanup, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useLiveChartPlugins } from './useLiveChartPlugins'

afterEach(cleanup)

describe('useLiveChartPlugins', () => {
  it('keeps the bridge and canvas stable while drawing current exact statistics and theme', () => {
    const output: unknown[] = []
    const overlay = (mean: number, sigma: number, color: string) => ({ afterDatasetsDraw: (chart: unknown) => output.push({ chart, mean, sigma, color }) })
    const { result, rerender } = renderHook(({ overlays }) => useLiveChartPlugins(overlays), { initialProps: { overlays: [overlay(100.05, 0.217944947177, 'amber')] } })
    const plugins = result.current.plugins, reference = result.current.chartRef, chart = { draw: vi.fn() }
    reference.current = chart; plugins[0].afterDatasetsDraw(chart)
    rerender({ overlays: [overlay(100.1, 0.3, 'blue')] })
    expect(result.current.plugins).toBe(plugins); expect(result.current.chartRef).toBe(reference); expect(reference.current).toBe(chart)
    expect(chart.draw).toHaveBeenCalledTimes(1)
    plugins[0].afterDatasetsDraw(chart)
    expect(output).toEqual([{ chart, mean: 100.05, sigma: 0.217944947177, color: 'amber' }, { chart, mean: 100.1, sigma: 0.3, color: 'blue' }])
  })
  it('forwards latest rank metadata and removes toggled-off overlays', () => {
    const before = vi.fn(), oldRank = vi.fn(), currentRank = vi.fn()
    const { result, rerender } = renderHook(({ overlays }) => useLiveChartPlugins(overlays), { initialProps: { overlays: [{ beforeDraw: before, afterDatasetsDraw: oldRank }] } })
    const bridge = result.current.plugins[0], chart = { draw: vi.fn() }
    result.current.chartRef.current = chart; bridge.beforeDraw(chart); bridge.afterDatasetsDraw(chart)
    rerender({ overlays: [{ beforeDraw: before, afterDatasetsDraw: currentRank }] }); bridge.afterDatasetsDraw(chart)
    expect(oldRank).toHaveBeenCalledTimes(1); expect(currentRank).toHaveBeenCalledWith(chart); expect(before).toHaveBeenCalledTimes(1)
    rerender({ overlays: [] }); bridge.beforeDraw(chart); bridge.afterDatasetsDraw(chart)
    expect(currentRank).toHaveBeenCalledTimes(1); expect(before).toHaveBeenCalledTimes(1); expect(chart.draw).toHaveBeenCalledTimes(2)
  })
})
