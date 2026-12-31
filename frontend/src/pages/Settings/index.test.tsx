// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SettingsPage } from './index'
import { StoreProvider, useStore } from '../../hooks/useStore'
import type { Settings } from '../../types/ipc'

const api = vi.hoisted(() => ({ getSettings: vi.fn(), updateSettings: vi.fn(), resetSettings: vi.fn(), clearCache: vi.fn(), quitApp: vi.fn(), setAutostart: vi.fn(), setTheme: vi.fn(), setFont: vi.fn() }))
vi.mock('../../lib/internal', () => api)
vi.mock('../../lib/theme', () => ({ setTheme: api.setTheme, setFont: api.setFont }))
vi.mock('./sections/SettingsAppearance', () => ({ SettingsAppearance: () => null }))
vi.mock('./sections/SettingsBenchmarkCatalog', () => ({ SettingsBenchmarkCatalog: () => null }))
vi.mock('./sections/SettingsUpdates', () => ({ SettingsUpdates: () => null }))

const settings: Settings = { steamIdOverride: '76561198000000000', statsDir: '/stats', sessionGapMinutes: 30, theme: 'dark', font: 'montserrat', maxExistingOnStart: 500 }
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
    const sanitized: Settings = { ...settings, statsDir: '/resolved-stats', sessionGapMinutes: 45, theme: 'nord', font: 'inter' }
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
    expect(api.setTheme).toHaveBeenCalledWith('nord')
    expect(api.setFont).toHaveBeenCalledWith('inter')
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
