// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it } from 'vitest'
import type { Benchmark, BenchmarkProgress } from '../../types/ipc'
import { ScenarioBenchmarkProgress } from './ScenarioBenchmarkProgress'

afterEach(cleanup)

const bench: Benchmark = {
  benchmarkName: 'Test', abbreviation: 'T', spreadsheetURL: '', color: '', rankCalculation: 'basic', difficulties: [],
}
const progress: BenchmarkProgress = {
  overallRank: 0, benchmarkProgress: 0,
  ranks: [{ name: 'Bronze', color: '#cd7f32' }, { name: 'Silver', color: '#c0c0c0' }],
  categories: [{ name: 'Clicking', groups: [{ scenarios: [{ name: 'Pasu', score: 150, scenarioRank: 1, thresholds: [50, 100, 200] }] }] }],
}
const show = (props: Partial<ComponentProps<typeof ScenarioBenchmarkProgress>>) => render(
  <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
    <ScenarioBenchmarkProgress selectedBenchId="test" bench={bench} progress={progress} scenarioName="Pasu" {...props} />
  </MemoryRouter>,
)

it('lists the scenario score and each rank target', () => {
  show({})
  expect(screen.getByText('150')).toBeTruthy()
  for (const text of ['Bronze', '100', 'Silver', '200']) expect(screen.getByText(text)).toBeTruthy()
})

it.each([
  ['no open benchmark', { selectedBenchId: null, bench: null, progress: null }, /^Open a benchmark/],
  ['a scenario outside the benchmark', { scenarioName: 'Air' }, /isn't part of the opened benchmark/],
  ['a failed load', { error: 'Offline' }, /^Offline$/],
])('explains %s', (_name, props, message) => {
  show(props)
  expect(screen.getByText(message)).toBeTruthy()
  expect(screen.queryByText('Bronze')).toBeNull()
})

it('says nothing until the benchmark has loaded', () => {
  show({ loading: true, progress: null })
  expect(screen.queryByText(/benchmark\b.*here|isn't part/)).toBeNull()
})
