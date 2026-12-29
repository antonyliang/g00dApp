import { describe, expect, it } from 'vitest'
import { describeCatalogStatus, describeSyncResult } from './catalog'
import type { CatalogSyncResult } from '../../types/ipc'

const when = (iso: string) => `<${iso}>`

describe('describeCatalogStatus', () => {
  it('names the built-in catalog and its size', () => {
    expect(describeCatalogStatus({ source: 'built-in', syncedAt: '', count: 135 }, when))
      .toBe('Built-in · 135 benchmarks')
  })

  it('names a synced catalog with when it was synced', () => {
    expect(describeCatalogStatus({ source: 'evxl', syncedAt: '2026-10-24T12:00:00Z', count: 136 }, when))
      .toBe('Synced from evxl.app <2026-10-24T12:00:00Z> · 136 benchmarks')
  })

  it('treats a synced catalog without a time as built in', () => {
    expect(describeCatalogStatus({ source: 'evxl', syncedAt: '', count: 2 }, when)).toBe('Built-in · 2 benchmarks')
  })

  it('uses the singular for one benchmark', () => {
    expect(describeCatalogStatus({ source: 'built-in', syncedAt: '', count: 1 }, when)).toBe('Built-in · 1 benchmark')
  })
})

describe('describeSyncResult', () => {
  const result = (added: number, changed: number, removed: number): CatalogSyncResult => ({
    added: Array.from({ length: added }, (_, i) => `a${i}`),
    changed: Array.from({ length: changed }, (_, i) => `c${i}`),
    removed: Array.from({ length: removed }, (_, i) => `r${i}`),
    count: 0,
    syncedAt: '',
  })

  it('lists every kind of change', () => {
    expect(describeSyncResult(result(62, 16, 1))).toBe('Added 62, updated 16, removed 1')
  })

  it('names only what happened, capitalised', () => {
    expect(describeSyncResult(result(0, 3, 0))).toBe('Updated 3')
    expect(describeSyncResult(result(0, 0, 2))).toBe('Removed 2')
  })

  it('says so when nothing changed', () => {
    expect(describeSyncResult(result(0, 0, 0))).toBe('Already up to date')
  })
})
