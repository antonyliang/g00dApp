// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, expect, it } from 'vitest'
import { ReviewLayout } from './ReviewLayout'

afterEach(cleanup)

it('opens a deep link in Review and switches between the three detail pages', () => {
  render(
    <MemoryRouter initialEntries={['/scenarios?scenario=VT']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes>
        <Route element={<ReviewLayout />}>
          <Route path="/scenarios" element="History" />
          <Route path="/sessions" element="Session summary" />
          <Route path="/stats" element="Volume" />
        </Route>
      </Routes>
    </MemoryRouter>,
  )
  expect(screen.getByRole('link', { current: 'page' }).textContent).toBe('Scenarios')
  expect(screen.getByText('History')).toBeTruthy()
  fireEvent.click(screen.getByRole('link', { name: 'Sessions' }))
  expect(screen.getByText('Session summary')).toBeTruthy()
  expect(screen.getByRole('link', { current: 'page' }).textContent).toBe('Sessions')
  fireEvent.click(screen.getByRole('link', { name: 'Statistics' }))
  expect(screen.getByText('Volume')).toBeTruthy()
  expect(screen.getByRole('link', { current: 'page' }).textContent).toBe('Statistics')
})
