// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SettingsPage } from './index'
import { StoreProvider, useStore } from '../../hooks/useStore'
import type { Settings } from '../../types/ipc'

const api = vi.hoisted(() => ({ getSettings: vi.fn(), updateSettings: vi.fn(), resetSettings: vi.fn(), clearCache: vi.fn() }))
vi.mock('../../lib/internal', () => api)
const openURL = vi.hoisted(() => vi.fn())
vi.mock('../../../wailsjs/runtime', () => ({ BrowserOpenURL: openURL }))
vi.mock('./sections/SettingsBenchmarkCatalog', () => ({ SettingsBenchmarkCatalog: () => <h3>Benchmarks</h3> }))
vi.mock('./sections/SettingsUpdates', () => ({ SettingsUpdates: () => null }))

const settings: Settings = { steamIdOverride: '76561198000000000', statsDir: '/stats', sessionGapMinutes: 30, maxExistingOnStart: 500 }
const StoreStatus = () => <output data-testid="session-gap">{useStore(state => state.sessionGapMinutes)}</output>
const page = () => render(<StoreProvider><SettingsPage /><StoreStatus /></StoreProvider>)
beforeEach(() => {
  vi.resetAllMocks()
  api.getSettings.mockResolvedValue(settings)
  api.updateSettings.mockResolvedValue(undefined)
  api.resetSettings.mockResolvedValue(undefined)
})
afterEach(cleanup)

describe('Settings page request outcomes', () => {
  it('shows a failed load and lets the user retry', async () => {
    api.getSettings.mockRejectedValueOnce(new Error('unreadable settings'))
    page()
    expect((await screen.findByRole('alert')).textContent).toContain('unreadable settings')
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect((await screen.findByLabelText('Stats directory') as HTMLInputElement).value).toBe('/stats')
    expect(screen.queryByRole('alert')).toBeNull()
    expect(api.getSettings).toHaveBeenCalledTimes(2)
  })
  it('uses the saved, sanitized settings in both the form and active application state', async () => {
    const sanitized: Settings = { ...settings, statsDir: '/resolved-stats', sessionGapMinutes: 45 }
    api.getSettings.mockResolvedValueOnce(settings).mockResolvedValueOnce(sanitized)
    page()
    const gap = await screen.findByRole<HTMLInputElement>('spinbutton', { name: 'Session gap (minutes)' })
    expect(gap.value).toBe('30')
    fireEvent.change(gap, { target: { value: '35' } })
    expect(screen.getByTestId('session-gap').textContent).toBe('20')
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(api.updateSettings).toHaveBeenCalledWith(expect.objectContaining({ sessionGapMinutes: 35 })))
    await waitFor(() => expect((screen.getByLabelText('Session gap (minutes)') as HTMLInputElement).value).toBe('45'))
    expect((screen.getByLabelText('Stats directory') as HTMLInputElement).value).toBe('/resolved-stats')
    expect(screen.getByTestId('session-gap').textContent).toBe('45')
  })
  it.each(['', '0', '4.5'])('requires a positive whole-number session gap before saving %j', async (value) => {
    page()
    const gap = await screen.findByRole('spinbutton', { name: 'Session gap (minutes)' })
    fireEvent.change(gap, { target: { value } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(screen.getByRole('alert').textContent).toContain('Enter a whole number of minutes greater than zero')
    expect(api.updateSettings).not.toHaveBeenCalled()
    expect(screen.getByTestId('session-gap').textContent).toBe('20')
  })
  it('shows that the cache is being cleared, then reports a failure', async () => {
    let fail = (_reason: Error) => {}
    api.clearCache.mockReturnValueOnce(new Promise((_resolve, reject) => { fail = reject }))
    const alert = vi.spyOn(window, 'alert').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})
    page()
    await screen.findByLabelText('Stats directory')
    fireEvent.click(screen.getByRole('button', { name: 'Clear Cache' }))
    expect(api.clearCache).not.toHaveBeenCalled()
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Clear Cache' })).getByRole('button', { name: 'Clear Cache' }))
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Clearing...' }).disabled).toBe(true)
    expect(screen.queryByRole('dialog')).toBeNull()
    fail(new Error('disk busy'))
    await waitFor(() => expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Clear Cache' }).disabled).toBe(false))
    expect(alert).toHaveBeenCalledWith('Failed to clear cache: disk busy')
  })
  it('keeps failed reset visible and allows a successful retry in the same dialog', async () => {
    api.resetSettings.mockRejectedValueOnce(new Error('disk full')).mockResolvedValueOnce(undefined)
    page()
    await screen.findByLabelText('Stats directory')
    fireEvent.click(screen.getByRole('button', { name: 'Reset to defaults' }))
    const dialog = screen.getByRole('dialog', { name: 'Reset Settings' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reset Selected' }))
    await waitFor(() => expect(within(dialog).getByRole('alert').textContent).toContain('disk full'))
    expect(screen.getByRole('dialog', { name: 'Reset Settings' })).toBe(dialog)
    expect(api.resetSettings).toHaveBeenCalledWith(true, false, false)
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reset Selected' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Reset Settings' })).toBeNull())
    expect(screen.queryByRole('alert')).toBeNull()
  })
})

it('reveals both catalog and family controls only under Advanced', async () => {
  page()
  const toggle = await screen.findByRole('button', { name: 'Show advanced' })
  expect(screen.queryByRole('heading', { name: 'Benchmarks' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Show scenario families' })).toBeNull()
  fireEvent.click(toggle)
  expect(screen.getByRole('heading', { name: 'Benchmarks' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Show scenario families' })).toBeTruthy()
  fireEvent.click(toggle)
  expect(screen.queryByRole('button', { name: 'Build dictionary' })).toBeNull()
})

it('guides setup until the Steam ID is saved and keeps typed paths intact', async () => {
  const statsDir = String.raw`D:\Steam Library\FPSAimTrainer\stats`
  api.getSettings.mockResolvedValueOnce({ ...settings, steamIdOverride: '', statsDir })
  page()
  const guide = await screen.findByRole('heading', { name: 'Set up your training history' })
  expect((screen.getByLabelText('Stats directory') as HTMLInputElement).value).toBe(statsDir)
  expect(screen.getByText('Manage → Browse local files')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Steam account details' }))
  expect(openURL).toHaveBeenCalledWith('https://store.steampowered.com/account/')
  fireEvent.change(screen.getByLabelText('Steam ID'), { target: { value: settings.steamIdOverride } })
  expect(guide.isConnected).toBe(true)
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(guide.isConnected).toBe(false))
  expect(api.updateSettings).toHaveBeenCalledWith(expect.objectContaining({ statsDir }))
})

it('discards edited settings without changing the active configuration', async () => {
  page()
  const folder = await screen.findByLabelText<HTMLInputElement>('Stats directory')
  const save = screen.getByRole<HTMLButtonElement>('button', { name: 'Save' })
  expect(save.disabled).toBe(true)
  fireEvent.change(folder, { target: { value: '/another' } })
  expect(save.disabled).toBe(false)
  fireEvent.click(screen.getByRole('button', { name: 'Discard changes' }))
  expect(folder.value).toBe(settings.statsDir)
  expect(save.disabled).toBe(true)
  expect(api.updateSettings).not.toHaveBeenCalled()
})
