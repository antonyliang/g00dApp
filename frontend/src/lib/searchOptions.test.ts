import { describe, expect, it } from 'vitest'
import { filterAndSortOptions, type SearchDropdownOption } from './searchOptions'
const options: SearchDropdownOption[] = [
  { label: 'Static Wide', value: 1 }, { label: 'Wide Static', value: 2 }, { label: 'Static', value: 3 },
  { label: 'Statical Small', value: 4 }, { label: 'Antistatic', value: 5 }, { label: 'Other', value: 6 },
]
describe('search policy', () => {
  it('ranks exact, first word, whole word, prefix and substring and preserves inputs', () => {
    const before = [...options]
    expect(filterAndSortOptions(options, 'STATIC').map(value => value.value)).toEqual([3, 1, 2, 4, 5])
    expect(options).toEqual(before)
  })
  it('matches multiple words and trailing-space whole-word semantics', () => {
    expect(filterAndSortOptions(options, 'wide stat').map(value => value.value).sort()).toEqual([1, 2])
    expect(filterAndSortOptions(options, 'static ').map(value => value.value).sort()).toEqual([1, 2, 3])
    expect(filterAndSortOptions(options, 'missing')).toEqual([])
  })
  it('sorts empty search and tied rankings alphabetically without converting numeric values', () => {
    expect(filterAndSortOptions(options, ' ').map(value => value.label)).toEqual([...options].map(value => value.label).sort((a, b) => a.localeCompare(b)))
    expect(filterAndSortOptions([{ label: 'Z wide', value: 1 }, { label: 'A wide', value: 2 }], 'wide').map(value => value.value)).toEqual([2, 1])
  })
})
