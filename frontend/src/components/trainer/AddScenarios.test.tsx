// @vitest-environment jsdom
import { useState, type ComponentProps, type ReactNode } from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { AddScenarios } from './AddScenarios'
import { run } from '../../lib/analysis/testFixtures'
import { parseRequirements } from '../../lib/trainer/menuBuilder'
import type { TrackedScenario } from '../../lib/trainer/tracker'
import type { Benchmark, BenchmarkProgress } from '../../types/ipc'

const recent = [run(100, 1, '✦ Pasu'), run(99, 2, 'Pasu'), run(80, 3, 'Already'), run(70, 4, 'Air')]
vi.mock('../../hooks/useStore', () => ({
  useStore: () => recent,
}))
vi.mock('../shared/VirtualizedList', () => ({
  VirtualizedList: ({ items, renderItem }: { items: string[]; renderItem: (item: string) => ReactNode }) =>
    <>{items.map(item => <div key={item}>{renderItem(item)}</div>)}</>,
}))

const benchmark: Benchmark = {
  abbreviation: 'VT', benchmarkName: 'S5', rankCalculation: 'basic', spreadsheetURL: '', color: '',
  difficulties: [{ kovaaksBenchmarkId: 7, difficultyName: 'Advanced', sharecode: '' }],
}
const progress: BenchmarkProgress = {
  overallRank: 0, benchmarkProgress: 0, ranks: [],
  categories: [{ name: 'Clicking', groups: [{ scenarios: ['Pasu', 'Bounce'].map(name => ({
    name, score: 0, scenarioRank: 0, thresholds: [],
  })) }] }],
}
function Picker(props: Omit<ComponentProps<typeof AddScenarios>, 'open' | 'setOpen'>) {
  const [open, setOpen] = useState(false)
  return <AddScenarios {...props} open={open} setOpen={setOpen} />
}

function openBuilder(defaultRatio = 0.95) {
  const onAdd = vi.fn<(scenarios: TrackedScenario[]) => void>()
  render(<Picker defaultRatio={defaultRatio} tracked={[{ name: 'already', goals: [] }]} benchmarks={[benchmark]} progresses={{ 7: progress }} onAdd={onAdd} />)
  fireEvent.click(screen.getByRole('button', { name: 'Add scenarios' }))
  return onAdd
}
const change = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

afterEach(cleanup)

it('combines selected recent plays and a benchmark without duplicates or previously tracked scenarios', () => {
  const onAdd = openBuilder()
  expect(screen.getAllByRole('checkbox')).toHaveLength(3)
  expect(screen.queryByText('Already')).toBeNull()
  change('Search scenarios', 'AIR')
  click('Select all (1)')
  change('Search scenarios', '')
  change('Scenario source', screen.getByRole<HTMLOptionElement>('option', { name: 'S5 · Advanced' }).value)
  click('Select all (2)')
  change('Score target (% of PB)', '90')
  change('Sensitivity 1', '20')
  click('+ Add sensitivity')
  change('Sensitivity 2', '30')
  click('+ Add sensitivity')
  expect(screen.getByText('3 selected · 18 qualifying plays')).toBeTruthy()
  click('Add to menu')
  const entries = onAdd.mock.calls[0][0]
  expect(entries.map(entry => entry.name)).toEqual(['Air', '✦ Pasu', 'Bounce'])
  for (const entry of entries) {
    expect(entry.goals.map(goal => [goal.cm360, goal.required, goal.seedRatio, goal.threshold]))
      .toEqual([[20, 2, 0.9, null], [30, 2, 0.9, null], [null, 2, 0.9, null]])
    expect(new Set(entry.goals.map(goal => goal.id)).size).toBe(3)
  }
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('persists a named set of sensitivity requirements independently of the score target', () => {
  openBuilder()
  change('Sensitivity 1', '35.5')
  change('Plays 1', '4')
  change('Score target (% of PB)', '88')
  change('Preset name', '  Precision  ')
  click('Save preset')
  expect(localStorage.getItem('trainer:sensitivityPresets')).toContain('Precision')
  click('Close dialog')
  click('Add scenarios')
  change('Load sensitivity preset', 'Precision')
  expect(screen.getByDisplayValue('35.5')).toBeTruthy()
  expect(screen.getByDisplayValue('4')).toBeTruthy()
  expect(screen.getByDisplayValue('95')).toBeTruthy()
  click('Delete preset')
  expect(screen.queryByLabelText('Load sensitivity preset')).toBeNull()
})

it('blocks invalid targets and keeps malformed sensitivities from silently becoming wildcard goals', () => {
  const onAdd = openBuilder()
  fireEvent.click(screen.getByLabelText('Air'))
  change('Score target (% of PB)', '101')
  click('Add to menu')
  change('Score target (% of PB)', '90')
  change('Sensitivity 1', 'oops')
  click('Add to menu')
  expect(onAdd).not.toHaveBeenCalled()
  expect(parseRequirements([{ plays: '0', sensitivity: '' }])).toBeNull()
  expect(parseRequirements([{ plays: '2.5', sensitivity: '30' }])).toBeNull()
  expect(parseRequirements([{ plays: '2', sensitivity: '-20' }])).toBeNull()
})

it('filters known gauntlets without discarding unknown scenarios', () => {
  render(<Picker defaultRatio={0.95} overrides={new Map([['Pasu', 'decay']])} tracked={[]} benchmarks={[]} progresses={{}} onAdd={vi.fn()} />)
  click('Add scenarios')
  change('Scoring type', 'hide')
  expect(screen.queryByText('✦ Pasu')).toBeNull()
  expect(screen.getByText('Air')).toBeTruthy()
})


it('defaults new scenarios to the percentage selected in Train', () => {
  const onAdd = openBuilder(0.85)
  expect(screen.getByDisplayValue('85')).toBeTruthy()
  fireEvent.click(screen.getByLabelText('Air'))
  click('Add to menu')
  expect(onAdd.mock.calls[0][0][0].goals[0].seedRatio).toBe(0.85)
})

it('keeps search focused while Enter checks the first match across successive searches', async () => {
  const onAdd = openBuilder()
  const search = screen.getByRole<HTMLInputElement>('searchbox', { name: 'Search scenarios' })
  await waitFor(() => expect(document.activeElement).toBe(search))
  const enter = () => fireEvent.keyDown(search, { key: 'Enter' })
  change('Search scenarios', 'a')
  const first = screen.getAllByRole<HTMLInputElement>('checkbox')[0]
  const firstName = first.getAttribute('aria-label')
  enter()
  expect(search.value).toBe('')
  expect(document.activeElement).toBe(search)
  expect(screen.getByLabelText<HTMLInputElement>(firstName!).checked).toBe(true)
  change('Search scenarios', 'a')
  expect(screen.queryByLabelText(firstName!)).toBeNull()
  expect(screen.getByRole('checkbox', { name: 'Air' })).toBeTruthy()
  enter()
  expect(search.value).toBe('')
  expect(screen.getByLabelText<HTMLInputElement>('Air').checked).toBe(true)
  change('Search scenarios', 'a')
  enter()
  expect(search.value).toBe('a')
  expect(screen.queryByRole('checkbox')).toBeNull()
  change('Search scenarios', 'no matches')
  enter()
  expect(search.value).toBe('no matches')
  change('Search scenarios', 'bounce')
  fireEvent.keyDown(search, { key: 'Enter', isComposing: true })
  expect(search.value).toBe('bounce')
  enter()
  expect(onAdd).not.toHaveBeenCalled()
  expect(document.activeElement).toBe(search)
  click('Add to menu')
  expect(onAdd.mock.calls[0][0].map(item => item.name)).toEqual([firstName, 'Air', 'Bounce'])
})

it('excludes checked results across sources and restores them after deselection or clear', () => {
  const onAdd = openBuilder()
  fireEvent.click(screen.getByLabelText('✦ Pasu'))
  change('Scenario source', screen.getByRole<HTMLOptionElement>('option', { name: 'S5 · Advanced' }).value)
  change('Search scenarios', 'pasu')
  expect(screen.queryByRole('checkbox')).toBeNull()
  change('Search scenarios', '')
  fireEvent.click(screen.getByLabelText('✦ Pasu'))
  change('Search scenarios', 'pasu')
  click('Select all (1)')
  expect(screen.queryByRole('checkbox')).toBeNull()
  click('Clear selection')
  expect(screen.getByLabelText<HTMLInputElement>('✦ Pasu').checked).toBe(false)
  change('Search scenarios', '')
  click('Select all (2)')
  click('Add to menu')
  expect(onAdd.mock.calls[0][0].map(item => item.name)).toEqual(['✦ Pasu', 'Bounce'])
})
