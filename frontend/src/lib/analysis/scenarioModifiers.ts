import { normalizeScenarioKey } from '../utils'

export const DEFAULT_MODIFIERS: readonly string[] = [
  'easy', 'easier', 'normal', 'medium', 'med', 'hard', 'harder', 'expert',
  'novice', 'intermediate', 'int', 'advanced',
  'small', 'smaller', 'large', 'larger', 'big', 'bigger',
  'slow', 'slower', 'slowed', 'faster',
]

const percentage = /^\d+(?:\.\d+)?%$/
const extendedSize = /^x+(?:small|large)$/
const separator = /^[+&-]$/

// Only remove entire words. Keep "Fast" in e.g. Close Fast Strafes and
// preserve the + in Aimerz+. A name made solely of modifiers stands alone.
export function scenarioFamilyKey(name: string, modifiers: readonly string[]): string {
  const original = normalizeScenarioKey(name)
  const words = original.split(' ')
  const remove = words.map((word, i) =>
    modifiers.includes(word) || extendedSize.test(word) || percentage.test(word)
    || (word === 'speed' && percentage.test(words[i - 1])))
  const kept = words.filter((word, i) => {
    if (remove[i]) return false
    if ((word === 'slightly' || word === 'extra') && remove[i + 1]) return false
    return true
  })
  while (kept.length && separator.test(kept[kept.length - 1])) kept.pop()
  const key = kept.join(' ')
  return /[\p{L}\p{N}]/u.test(key) ? key : original
}

/** Normalized scenario key to an exact family key, or null to isolate it. */
export type FamilyOverrides = Readonly<Record<string, string | null>>
export const STANDALONE_PREFIX = '\u0000standalone:'

export function resolvedFamilyKey(name: string, modifiers: readonly string[], overrides: FamilyOverrides): string {
  const key = normalizeScenarioKey(name)
  if (!Object.hasOwn(overrides, key)) return scenarioFamilyKey(key, modifiers)
  const family = overrides[key]
  return family === null ? STANDALONE_PREFIX + key : family
}

// Even repeated substitutions can be different mechanics, versions or editions.
// The scan proposes terms for review. It never changes the active dictionary.
const protectedTerms = new Set([
  'click', 'clicking', 'tracking', 'switching', 'reload', 'invincible', 'bot', 'bots',
  'micro', 'mini', 'precision', 'precise', 'close', 'far', 'wide', 'fast', 'speed',
  'static', 'dynamic', 'revolving', 'dodge', 'vertical', 'horizontal', 'strafes',
  'pasu', 'smallflicks', 'revosect', 'euphoric', 'zeukos', 'te', 'perfected', 'goated',
  'pokeball', 'no', 'ufo', 'viscose', 'vt', 'voltaic', 'avasive', 'raim', 'ow',
])

export function discoverModifiers(names: readonly string[]): { term: string; examples: string[] }[] {
  const families = new Map<string, string>()
  for (const name of names) {
    const key = scenarioFamilyKey(name, DEFAULT_MODIFIERS)
    if (key && !families.has(key)) families.set(key, name)
  }
  const candidates = new Map<string, Set<string>>()
  for (const [key, name] of families) {
    const words = key.split(' ')
    // An unknown term must explain an actual match after known modifiers
    // are stripped. Never infer that the first word (often the task) is a modifier.
    for (let i = 1; i < words.length; i++) {
      const term = words[i]
      if (!/^\p{L}{2,32}$/u.test(term) || protectedTerms.has(term) || DEFAULT_MODIFIERS.includes(term)) continue
      const other = families.get(scenarioFamilyKey(name, [...DEFAULT_MODIFIERS, term]))
      if (!other || other === name) continue
      const examples = candidates.get(term) ?? new Set<string>()
      examples.add(name).add(other)
      candidates.set(term, examples)
    }
  }
  return Array.from(candidates, ([term, examples]) => ({ term, examples: [...examples].sort() }))
    .sort((a, b) => b.examples.length - a.examples.length || a.term.localeCompare(b.term))
}
