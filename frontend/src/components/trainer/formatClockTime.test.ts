import { expect, it } from 'vitest'
import { formatClockTime } from './formatClockTime'

it('shows the local hour and minute without the date or seconds', () => {
  const at = new Date(2026, 0, 2, 15, 7, 42)
  const text = formatClockTime(at.getTime())
  expect(text).toMatch(/^(03|3|15):07( ?[AP]M)?$/i)
})
