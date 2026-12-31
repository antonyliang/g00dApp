// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import product from '../../../../../product.json'
import { StoreProvider } from '../../../hooks/useStore'
import { SettingsPage } from '../index'
import { SettingsUpdates } from './SettingsUpdates'

const api = vi.hoisted(() => ({
  checkForUpdate: vi.fn(), installUpdate: vi.fn(), getSettings: vi.fn(), updateSettings: vi.fn(),
}))
const open = vi.hoisted(() => vi.fn())
vi.mock('../../../lib/internal', () => api)
vi.mock('../../../lib/theme', () => ({ setTheme: vi.fn(), setFont: vi.fn() }))
vi.mock('../../../../wailsjs/runtime', () => ({ BrowserOpenURL: open }))
vi.mock('./SettingsAppearance', () => ({ SettingsAppearance: () => null }))
vi.mock('./SettingsBenchmarkCatalog', () => ({ SettingsBenchmarkCatalog: () => null }))

const release = { version: '2.3.4', available: true, notes: 'A new chart' }
const check = () => fireEvent.click(screen.getByRole('button', {name: 'Check for updates'}))

beforeEach(() => {
  vi.resetAllMocks()
  // jsdom does not implement showModal.
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  api.checkForUpdate.mockResolvedValue(release)
})

afterEach(cleanup)

it('only checks on request, blocks duplicate checks and reports an up-to-date version', async () => {
  let finish!: () => void
  api.checkForUpdate.mockReturnValue(new Promise(resolve => {
    finish = () => resolve({ ...release, available: false })
  }))
  render(<SettingsUpdates unsaved={false} saving={false} />)
  expect(screen.getByText(product.name + ' v' + product.version)).toBeTruthy()
  expect(api.checkForUpdate).not.toHaveBeenCalled()
  check()
  fireEvent.click(screen.getByText('Checking…'))
  expect(api.checkForUpdate).toHaveBeenCalledTimes(1)
  await act(async () => finish())
  expect(screen.getByText('You’re up to date.')).toBeTruthy()
  expect(screen.queryByText('Update and restart')).toBeNull()
})

it('offers a manual fallback and allows retrying after either check or installation fails', async () => {
  api.checkForUpdate.mockRejectedValueOnce('offline')
  api.installUpdate.mockRejectedValueOnce('checksum mismatch')
  render(<SettingsUpdates unsaved={false} saving={false} />)
  check()
  expect((await screen.findByRole('alert')).textContent).toContain('offline')
  fireEvent.click(screen.getByText('GitHub releases'))
  expect(open).toHaveBeenCalledWith('https://github.com/' + product.repository + '/releases/latest')
  check()
  fireEvent.click(await screen.findByText('Update and restart'))
  expect((await screen.findByRole('alert')).textContent).toContain('checksum mismatch')
  expect(screen.queryByRole('dialog')).toBeNull()
  check()
  expect(await screen.findByText('Update and restart')).toBeTruthy()
  expect(screen.queryByRole('alert')).toBeNull()
})

it('protects unsaved Settings and only installs the displayed version after explicit action', async () => {
  api.getSettings.mockResolvedValue({
    steamIdOverride: '76561198000000000', statsDir: '/stats', sessionGapMinutes: 30, theme: 'dark', font: 'montserrat',
  })
  render(<StoreProvider><SettingsPage /></StoreProvider>)
  const directory = await screen.findByLabelText('Stats directory')
  fireEvent.change(directory, {target: {value: '/changed'}})
  check()
  const install = await screen.findByRole<HTMLButtonElement>('button', {name: 'Update and restart'})
  expect(screen.getByText('Version 2.3.4 is available.')).toBeTruthy()
  expect(screen.getByText(release.notes)).toBeTruthy()
  expect(screen.getByText('Save your changes before updating.')).toBeTruthy()
  fireEvent.click(install)
  expect(api.installUpdate).not.toHaveBeenCalled()
  fireEvent.change(directory, {target: {value: '/stats'}})
  expect(install.disabled).toBe(false)
  fireEvent.change(directory, {target: {value: '/changed'}})
  await act(async () => { fireEvent.click(screen.getByText('Save')) })
  expect(api.installUpdate).not.toHaveBeenCalled()
  fireEvent.click(install)
  expect(api.installUpdate).toHaveBeenCalledWith('2.3.4')
  expect(screen.getByRole('dialog', {name: 'Updating app'})).toBeTruthy()
})
