// @vitest-environment jsdom
import { renderHook, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { useFavoriteBenchmarkInsights } from './useFavoriteBenchmarkBadges'

const benchmarks = vi.hoisted(() => ({ data: vi.fn(), load: vi.fn() }))
vi.mock('./useBenchmarkData', () => ({ useBenchmarkData: benchmarks.data }))
vi.mock('../lib/internal', () => ({ getAllBenchmarkProgresses: benchmarks.load }))

it('refreshes badges and relative weaknesses together after a new play', async () => {
  benchmarks.data.mockReturnValue({ favorites: ['vt'], byId: {
    vt: { benchmarkName: 'Voltaic', difficulties: [{ difficultyName: 'Intermediate', kovaaksBenchmarkId: 1 }] },
  } })
  const progress = (score: number) => ({
    progresses: { 1: {
      ranks: [{ name: 'Gold' }, { name: 'Jade' }],
      categories: [{ name: 'Tracking', groups: [{ scenarios: ['Air', 'High', 'Top'].map(name => ({
        name, score: name === 'Air' ? score : 200, thresholds: [0, 100, 200],
      })) }] }],
    } },
  })
  benchmarks.load.mockResolvedValueOnce(progress(100)).mockResolvedValueOnce(progress(200))

  const first = { name: 'Air', date: '2026-06-13 10:00:00', score: 100 }
  const { result, rerender, unmount } = renderHook(runs => useFavoriteBenchmarkInsights(runs), { initialProps: [first] })
  await waitFor(() => expect(result.current.weaknesses.has('air')).toBe(true))
  expect(result.current.badges.get('air')?.[0].rank?.name).toBe('Gold')
  rerender([first, { ...first, date: '2026-06-13 10:02:00', score: 200 }])
  await waitFor(() => expect(result.current.weaknesses.size).toBe(0))
  expect(result.current.badges.get('air')?.[0].rank?.name).toBe('Jade')
  expect(benchmarks.load).toHaveBeenCalledTimes(2)
  unmount()
})
