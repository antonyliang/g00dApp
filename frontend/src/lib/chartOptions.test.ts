import { expect, it } from 'vitest'
import { tooltipColors } from './chartOptions'

it('outlines tooltips and separates the title from the body', () => {
  expect(tooltipColors({ tooltipBg: '#111', textPrimary: '#fff', textSecondary: '#aaa', tooltipBorder: '#333' }))
    .toEqual({ backgroundColor: '#111', titleColor: '#fff', bodyColor: '#aaa', borderColor: '#333', borderWidth: 1 })
})
