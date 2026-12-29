import { ChevronDown, ChevronUp, Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useOpenInSessions } from '../../hooks/useOpenInSessions'
import { usePageState } from '../../hooks/usePageState'
import { selectScenarios, type ScenarioSort, type ScenarioSortKey } from '../../lib/analysis/training'
import { formatDuration, formatFraction, formatNumber } from '../../lib/utils'
import type { ScenarioTraining } from '../../types/ipc'
import { Input } from '../shared/Input'

const COLUMNS: ReadonlyArray<{ key: ScenarioSortKey; label: string }> = [
  { key: 'name', label: 'Scenario' },
  { key: 'runs', label: 'Runs' },
  { key: 'seconds', label: 'Time played' },
  { key: 'avgScore', label: 'Avg score' },
  { key: 'bestScore', label: 'Best score' },
]

type ScenarioTrainingTableProps = {
  scenarios: ScenarioTraining[]
  totalSeconds: number
}

export function ScenarioTrainingTable({ scenarios, totalSeconds }: ScenarioTrainingTableProps) {
  const openInSessions = useOpenInSessions()
  const [query, setQuery] = useState('')
  const [sort, setSort] = usePageState<ScenarioSort>('scenarioSort', { key: 'seconds', descending: true })
  const rows = useMemo(() => selectScenarios(scenarios, query, sort), [scenarios, query, sort])

  // Numbers are most useful largest first, names A to Z.
  const sortBy = (key: ScenarioSortKey) =>
    setSort(prev => ({ key, descending: prev.key === key ? !prev.descending : key !== 'name' }))

  return (
    <div className="bg-surface-2 rounded border border-primary">
      <div className="flex items-center justify-between gap-3 px-3 py-2 border-b border-primary">
        <div className="text-sm font-medium text-primary">Scenarios ({formatNumber(rows.length)})</div>
        <Input
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="Search scenarios..."
          icon={<Search size={14} />}
          size="sm"
        />
      </div>
      <div className="max-h-96 overflow-auto">
        <table className="w-full text-sm">
          <thead>
            <tr>
              {COLUMNS.map(({ key, label }) => {
                const active = sort.key === key
                const SortIcon = sort.descending ? ChevronDown : ChevronUp
                return (
                  <th
                    key={key}
                    aria-sort={active ? (sort.descending ? 'descending' : 'ascending') : 'none'}
                    className={`sticky top-0 bg-surface-2 px-3 py-2 text-xs font-medium whitespace-nowrap shadow-[inset_0_-1px_0_var(--border-primary)] ${key === 'name' ? 'text-left' : 'text-right'}`}
                  >
                    <button
                      type="button"
                      onClick={() => sortBy(key)}
                      className={`inline-flex items-center gap-1 hover:text-primary ${key === 'name' ? '' : 'flex-row-reverse'} ${active ? 'text-primary' : 'text-secondary'}`}
                    >
                      {label}
                      <SortIcon size={12} className={active ? '' : 'invisible'} aria-hidden="true" />
                    </button>
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map(s => (
              <tr key={s.name} className="border-t first:border-t-0 border-primary hover:bg-surface-3">
                <td className="px-3 py-1.5 w-full max-w-0">
                  <button
                    type="button"
                    onClick={() => openInSessions(s.name)}
                    title={`Open ${s.name} in Sessions`}
                    className="block max-w-full truncate text-left text-primary hover:underline"
                  >
                    {s.name}
                  </button>
                </td>
                <td className="px-3 py-1.5 text-right tabular-nums whitespace-nowrap">{formatNumber(s.runs)}</td>
                <td className="px-3 py-1.5 text-right tabular-nums whitespace-nowrap">
                  {formatDuration(s.seconds * 1000)}
                  <span className="inline-block w-14 text-secondary">{formatFraction(totalSeconds > 0 ? s.seconds / totalSeconds : 0)}</span>
                </td>
                <td className="px-3 py-1.5 text-right tabular-nums whitespace-nowrap">{formatNumber(s.avgScore, 1)}</td>
                <td className="px-3 py-1.5 text-right tabular-nums whitespace-nowrap">{formatNumber(s.bestScore, 1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length === 0 && <div className="p-3 text-sm text-secondary">No scenarios match your search.</div>}
    </div>
  )
}
