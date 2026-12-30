import { expect, it } from 'vitest'
import { validSteamId } from './steamId'

it('accepts a pasted SteamID64 with surrounding whitespace', () => {
  expect(validSteamId(' 76561198000000001 ')).toBe(true)
})

it.each([undefined, '', '  ', '123', '7656119800000000x', '765611980000000012'])('rejects an invalid Steam ID %j', id => {
  expect(validSteamId(id)).toBe(false)
})
