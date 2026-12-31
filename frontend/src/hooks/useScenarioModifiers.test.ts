// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { DEFAULT_MODIFIERS } from '../lib/analysis/scenarioModifiers'
import { useScenarioModifiers } from './useScenarioModifiers'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  localStorage.clear()
})

it('shares a manual refresh immediately and retains the selection across mounts', () => {
  const settings = renderHook(useScenarioModifiers)
  const rating = renderHook(useScenarioModifiers)
  expect(rating.result.current.updatedAt).toBeNull()
  act(() => settings.result.current.save(['silver', 'silver']))
  expect(rating.result.current.modifiers).toContain('silver')
  expect(rating.result.current.updatedAt).toBeTruthy()
  cleanup()
  const reloaded = renderHook(useScenarioModifiers)
  expect(reloaded.result.current.extras).toEqual(['silver'])
  act(() => reloaded.result.current.save([]))
  expect(reloaded.result.current.modifiers).toEqual(DEFAULT_MODIFIERS)
})

it('retains the active dictionary if storage fails', () => {
  const { result } = renderHook(useScenarioModifiers)
  act(() => result.current.save(['giant']))
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full') })
  expect(() => result.current.save([])).toThrow('full')
  expect(result.current.extras).toEqual(['giant'])
})

it.each(['bad json', '{"extras":[13],"updatedAt":"2026-01-01"}'])('ignores an invalid saved dictionary %s', raw => {
  localStorage.setItem('aimRating:scenarioModifiers:v1', raw)
  expect(renderHook(useScenarioModifiers).result.current.modifiers).toEqual(DEFAULT_MODIFIERS)
})

it('shares overrides independently of dictionary updates, including across mounts and resets', () => {
  const settings = renderHook(useScenarioModifiers)
  const rating = renderHook(useScenarioModifiers)
  const overrides = { focus: null, 'focus hard': 'tracking' }
  act(() => settings.result.current.saveOverrides(overrides))
  expect(rating.result.current.overrides).toEqual(overrides)
  expect(rating.result.current.updatedAt).toBeNull()
  act(() => settings.result.current.save(['giant']))
  cleanup()
  const { result } = renderHook(useScenarioModifiers)
  expect(result.current.overrides).toEqual(overrides)
  act(() => result.current.saveOverrides({}))
  expect(result.current.overrides).toEqual({})
  expect(result.current.extras).toEqual(['giant'])
})

it('retains saved overrides after a failed edit', () => {
  const { result } = renderHook(useScenarioModifiers)
  act(() => result.current.saveOverrides({ focus: null }))
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full') })
  expect(() => result.current.saveOverrides({})).toThrow('full')
  expect(result.current.overrides).toEqual({ focus: null })
})

it('ignores malformed saved assignments without discarding valid entries', () => {
  localStorage.setItem('aimRating:familyOverrides:v1', JSON.stringify({ focus: null, bad: [], blank: ' ', another: 123 }))
  expect(renderHook(useScenarioModifiers).result.current.overrides).toEqual({ focus: null })
})
