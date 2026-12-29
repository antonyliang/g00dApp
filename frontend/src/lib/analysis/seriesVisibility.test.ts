import { describe, expect, it } from 'vitest'
import { DEFAULT_HIDDEN_SERIES, SERIES_LABELS, toggleSeries } from './seriesVisibility'

describe('toggleSeries', () => {
  it('hides a shown series', () => {
    expect(toggleSeries([], SERIES_LABELS.acc)).toEqual([SERIES_LABELS.acc])
  })

  it('shows a hidden series and leaves the others hidden', () => {
    expect(toggleSeries([SERIES_LABELS.acc, SERIES_LABELS.ttk], SERIES_LABELS.ttk)).toEqual([SERIES_LABELS.acc])
  })

  it('round-trips back to where it started', () => {
    expect(toggleSeries(toggleSeries(DEFAULT_HIDDEN_SERIES, SERIES_LABELS.acc), SERIES_LABELS.acc))
      .toEqual(DEFAULT_HIDDEN_SERIES)
  })

  it('does not modify its input', () => {
    const hidden = [SERIES_LABELS.ttk]
    toggleSeries(hidden, SERIES_LABELS.acc)
    expect(hidden).toEqual([SERIES_LABELS.ttk])
  })
})

describe('DEFAULT_HIDDEN_SERIES', () => {
  it('shows Score and Accuracy and hides TTK', () => {
    expect(DEFAULT_HIDDEN_SERIES).toEqual([SERIES_LABELS.ttk])
  })
})
