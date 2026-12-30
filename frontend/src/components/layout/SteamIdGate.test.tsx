// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { StoreProvider } from '../../hooks/useStore'
import { SettingsPage } from '../../pages/Settings'
import type { Settings } from '../../types/ipc'
import { AppLayout } from './AppLayout'

const api = vi.hoisted(() => ({
  getRecentScenarios: async () => [],
  getSettings: vi.fn(),
  updateSettings: vi.fn(),
  resetSettings: vi.fn(),
}))
vi.mock('../../lib/internal', () => api)
vi.mock('../../../wailsjs/runtime', () => ({ EventsOn: () => () => {} }))
vi.mock('../../lib/theme', () => ({ setTheme: vi.fn(), setFont: vi.fn() }))
vi.mock('../../pages/Settings/sections/SettingsAppearance', () => ({ SettingsAppearance: () => null }))
vi.mock('../../pages/Settings/sections/SettingsBenchmarkCatalog', () => ({ SettingsBenchmarkCatalog: () => null }))
vi.mock('../../pages/Settings/sections/SettingsUpdates', () => ({ SettingsUpdates: () => null }))

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
})

const defaults: Settings = { statsDir: '/stats', sessionGapMinutes: 20, theme: 'dark', font: 'montserrat', maxExistingOnStart: 500 }
const steamId = '76561198000000000'

function Location() {
  return <output aria-label="Path">{useLocation().pathname}</output>
}

function openBenchmarks(steamIdOverride?: string) {
  let saved: Settings = { ...defaults, steamIdOverride }
  api.getSettings.mockImplementation(async () => saved)
  api.updateSettings.mockImplementation(async (next: Settings) => { saved = next })
  api.resetSettings.mockImplementation(async () => { saved = defaults })
  const mounted = vi.fn()
  function Benchmarks() {
    mounted()
    return <h1>Benchmark catalog</h1>
  }
  render(
    <MemoryRouter initialEntries={['/benchmarks']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <StoreProvider>
        <Location />
        <Routes>
          <Route element={<AppLayout />}>
            <Route path="/benchmarks" element={<Benchmarks />} />
            <Route path="/settings" element={<SettingsPage />} />
          </Route>
        </Routes>
      </StoreProvider>
    </MemoryRouter>,
  )
  return mounted
}

it('opens a direct benchmark link when a Steam ID is already saved', async () => {
  openBenchmarks(steamId)
  expect(await screen.findByRole('heading', { name: 'Benchmark catalog' })).toBeTruthy()
  expect(screen.getByLabelText('Path').textContent).toBe('/benchmarks')
})

it.each([undefined, '   ', 'not-an-id'])('redirects a missing or invalid Steam ID (%j) before rendering a protected page', async value => {
  const benchmarks = openBenchmarks(value)
  const field = await screen.findByRole<HTMLInputElement>('textbox', { name: 'Steam ID override' })
  expect(screen.getByLabelText('Path').textContent).toBe('/settings')
  expect(benchmarks).not.toHaveBeenCalled()
  expect(field.required).toBe(true)
  expect(field.getAttribute('aria-invalid')).toBe('true')
  expect(screen.queryByRole('link', { name: /^(Train|Benchmarks|Review)$/ })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(api.updateSettings).not.toHaveBeenCalled()
})

it('unlocks only after a successful save and locks again when settings are reset', async () => {
  openBenchmarks()
  const field = await screen.findByRole('textbox', { name: 'Steam ID override' })
  fireEvent.change(field, { target: { value: steamId } })
  expect(screen.queryByRole('link', { name: 'Train' })).toBeNull()

  api.updateSettings.mockRejectedValueOnce(new Error('disk full'))
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(await screen.findByText(/disk full/)).toBeTruthy()
  expect(screen.queryByRole('link', { name: 'Train' })).toBeNull()

  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(await screen.findByRole('link', { name: 'Train' })).toBeTruthy()
  expect(api.updateSettings).toHaveBeenLastCalledWith(expect.objectContaining({ steamIdOverride: steamId }))
  fireEvent.click(screen.getByRole('button', { name: 'Reset to defaults' }))
  fireEvent.click(screen.getByRole('button', { name: 'Reset Selected' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(screen.getByRole('textbox', { name: 'Steam ID override' }).getAttribute('aria-invalid')).toBe('true')
  expect(screen.queryByRole('link', { name: 'Train' })).toBeNull()
})
