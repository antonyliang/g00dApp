// @vitest-environment jsdom
import { afterAll, beforeAll, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { applyTheme, getSavedTheme, resolveTheme, THEMES } from './theme'

const style = document.createElement('style')
beforeAll(() => {
  style.textContent = readFileSync('src/theme.css', 'utf8')
  document.head.append(style)
})
afterAll(() => {
  style.remove()
  document.documentElement.className = ''
})

// jsdom exposes unresolved aliases for custom properties. Resolve the palette's
// solid colors to compare the foreground and background a user actually sees.
function luminance(token) {
  const palette = getComputedStyle(document.documentElement)
  const value = palette.getPropertyValue('--' + token).trim()
  const alias = value.match(/^var\(--([\w-]+)\)$/)
  const hex = alias ? palette.getPropertyValue('--' + alias[1]).trim() : value
  expect(hex, token).toMatch(/^#[\da-f]{6}$/i)
  const [r, g, b] = [1, 3, 5].map(start => {
    const c = parseInt(hex.slice(start, start + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function readable(text, background) {
  const a = luminance(text), b = luminance(background)
  const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
  expect(ratio, text + ' on ' + background).toBeGreaterThanOrEqual(4.5)
}

it.each(THEMES)('keeps navigation and launch text readable with %s selected', theme => {
  applyTheme(theme)
  readable('shell-text', 'shell-bg')
  readable('shell-muted', 'shell-bg')
  readable('shell-on-accent', 'shell-accent')
  expect(getComputedStyle(document.documentElement).getPropertyValue('--shell-border')).toBeTruthy()
})

it.each(['light', 'gruvbox-light', 'ocean', 'solarized-light'])('opens saved %s preferences in dark mode', theme => {
  localStorage.setItem('g00dApp.theme', theme)
  expect(getSavedTheme()).toBe('dark')
  localStorage.removeItem('g00dApp.theme')
})

it('preserves supported palettes and defaults missing or unknown settings to dark', () => {
  expect(resolveTheme('Nord')).toBe('nord')
  expect(resolveTheme(null)).toBe('dark')
  expect(resolveTheme('unknown')).toBe('dark')
})

it('keeps goal status, labels and controls legible in dark mode', () => {
  applyTheme('dark')
  for (const surface of ['bg-primary', 'bg-secondary', 'bg-tertiary']) {
    readable('text-primary', surface)
    readable('text-secondary', surface)
    readable('accent-primary', surface)
    readable('success', surface)
  }
  readable('success', 'success-wash')
  readable('text-on-accent', 'accent-primary')
  readable('text-on-danger', 'error')
})
