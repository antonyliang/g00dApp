import { expect, it } from 'vitest'
import { DEFAULT_MODIFIERS, discoverModifiers, resolvedFamilyKey, scenarioFamilyKey } from './scenarioModifiers'

it.each([
  ['✦ BeanTS 73.5% Speed', 'beants'],
  ['StaticSwitchingVox xxSmall', 'staticswitchingvox'],
  ['BeanTS XXXLarge', 'beants'],
  ['Whisphere Med 60s', 'whisphere 60s'],
  ['Whisphere Small & Slow 75%', 'whisphere'],
  ['Air Pure Revosect Int', 'air pure revosect'],
  ['Controlsphere Click Easy', 'controlsphere click'],
  ['Controlsphere Medium', 'controlsphere'],
  ['Aimerz+  VT  Pasu Novice S5', 'aimerz+ vt pasu s5'],
  ['1w2ts reload smallflicks slightly larger', '1w2ts reload smallflicks'],
  ['Close Fast Strafes', 'close fast strafes'],
  ['Flower Hard 50cm', 'flower 50cm'],
  ['PGTI Voltaic Easy Slower - 80%', 'pgti voltaic'],
  ['Easy Hard', 'easy hard'],
])('groups %s as %s', (name, expected) => {
  expect(scenarioFamilyKey(name, DEFAULT_MODIFIERS)).toBe(expected)
})

it('uses approved additions for unseen scenarios, including a variant without its base', () => {
  expect(scenarioFamilyKey('Pasu Giant', DEFAULT_MODIFIERS)).toBe('pasu giant')
  expect(scenarioFamilyKey('Pasu Giant', [...DEFAULT_MODIFIERS, 'giant'])).toBe('pasu')
})

it('finds a matching base after removing known modifiers and ignores repeated plays', () => {
  const names = ['BeanTS Easy', 'BeanTS Giant', 'BeanTS Giant', 'Focus Giant 50cm', 'Focus 50cm']
  expect(discoverModifiers(names)).toEqual([{ term: 'giant', examples: ['BeanTS Easy', 'BeanTS Giant', 'Focus 50cm', 'Focus Giant 50cm'] }])
})

it('avoids suggesting mechanics, scenario identities, editions, numbered tokens and unmatched words', () => {
  expect(discoverModifiers(['Controlsphere', 'Controlsphere Click', 'Controlsphere Far', 'Pasu Viscose',
    'Pasu', 'Pasu V2', 'Pasu 30s', 'VT Pasu S5', 'VT Popcorn S5', 'BeanTS 25%', 'BeanTS XXSmall', 'BeanTS', 'X Odd'])).toEqual([])
})

it('pins only the chosen variant to an exact family despite modifier changes', () => {
  const overrides = { 'focus hard': 'aim giant' }
  expect(resolvedFamilyKey('✦ Focus  HARD', [...DEFAULT_MODIFIERS, 'giant'], overrides)).toBe('aim giant')
  expect(resolvedFamilyKey('Focus Easy', DEFAULT_MODIFIERS, overrides)).toBe('focus')
  expect(resolvedFamilyKey('Constructor', DEFAULT_MODIFIERS, overrides)).toBe('constructor')
})

it('isolates a base scenario from its automatic family and other standalone variants', () => {
  const overrides = { focus: null, 'focus easy': null }
  const families = ['Focus', 'Focus Hard', 'Focus Easy'].map(name => resolvedFamilyKey(name, DEFAULT_MODIFIERS, overrides))
  expect(new Set(families).size).toBe(3)
  expect(resolvedFamilyKey('FOCUS', [], overrides)).toBe(families[0])
})
