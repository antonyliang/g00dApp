// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { BenchmarkCard } from './BenchmarkCard'

afterEach(cleanup)

it('shows the abbreviation badge only when the benchmark has one', () => {
  const props = { id: 'x', title: 'GPSv3', color: '#fff', isFavorite: false, onOpen: () => {}, onToggleFavorite: () => {} }
  const { container, rerender } = render(<BenchmarkCard {...props} abbreviation="GPS" />)
  expect(screen.getByText('GPS').title).toBe('GPS')
  rerender(<BenchmarkCard {...props} abbreviation="" />)
  expect(screen.getByText('GPSv3')).toBeTruthy()
  expect(container.querySelector('span')).toBeNull()
})
