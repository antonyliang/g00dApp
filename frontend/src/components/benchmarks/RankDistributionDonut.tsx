import { useMemo } from 'react';
import { Doughnut } from 'react-chartjs-2';
import { rankCounts } from '../../lib/benchmarks/rankAnalysis'
import { useChartTheme } from '../../hooks/useChartTheme';
import { usePageState } from '../../hooks/usePageState';
import { CHART_DECIMALS } from '../../lib/constants';
import { formatNumber } from '../../lib/utils';
import type { Benchmark, BenchmarkProgress } from '../../types/ipc';
import { ChartBox } from '../shared/ChartBox';
import { Dropdown } from '../shared/Dropdown';

type RankDistributionDonutProps = {
  bench: Benchmark
  progress: BenchmarkProgress
  difficultyIndex: number
  height?: number
}

export function RankDistributionDonut({ bench, progress, difficultyIndex, height = 360 }: RankDistributionDonutProps) {
  const rankDefs = progress?.ranks || []
  const theme = useChartTheme()

  type ScopeLevel = 'all' | 'category' | 'subcategory'
  const scopeKey = `bench:ranks:${bench.difficulties[difficultyIndex]?.kovaaksBenchmarkId}`
  const [level, setLevel] = usePageState<ScopeLevel>(`${scopeKey}:level`, 'all')
  const [catIdx, setCatIdx] = usePageState<number>(`${scopeKey}:catIdx`, 0)
  const [subIdx, setSubIdx] = usePageState<number>(`${scopeKey}:subIdx`, 0)

  const categories = progress?.categories || []

  const categoryIndex = categories[catIdx] ? catIdx : 0
  const cat = categories[categoryIndex]
  const groupIndex = cat?.groups?.[subIdx] ? subIdx : 0
  const scopeScenarios = useMemo(() => {
    if (level === 'all') return categories.flatMap(c => c.groups.flatMap(g => g.scenarios))
    if (!cat) return []
    if (level === 'category') return cat.groups.flatMap(g => g.scenarios)
    return cat.groups?.[groupIndex]?.scenarios ?? []
  }, [categories, level, cat, groupIndex])

  const counts = useMemo(() => rankCounts(scopeScenarios, rankDefs.length), [scopeScenarios, rankDefs.length])
  const labels = useMemo(() => ['Unranked', ...rankDefs.map(r => r.name)], [rankDefs])
  const bgColors = useMemo(() => [theme.neutral, ...rankDefs.map(r => r.color)], [rankDefs, theme.neutral])

  const data = useMemo(() => ({
    labels,
    datasets: [
      {
        label: 'Scenarios by achieved rank',
        data: counts,
        backgroundColor: bgColors,
        borderColor: bgColors,
        borderWidth: 1,
      }
    ]
  }), [labels, counts, bgColors])

  const options = useMemo(() => ({
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: theme.tooltipBg,
        titleColor: theme.textPrimary,
        bodyColor: theme.textSecondary,
        borderColor: theme.tooltipBorder,
        borderWidth: 1,
        callbacks: {
          label: (ctx: any) => {
            const v = ctx.parsed ?? ctx.raw ?? ctx.raw?.y ?? 0
            return `${ctx.label}: ${formatNumber(Number(v ?? 0), CHART_DECIMALS.numTooltip)}`
          }
        }
      },
    },
  }), [theme])

  // Build controls for scope selection
  const catOptions = categories.map((c, i) => ({ label: c.name || `Category ${i + 1}`, value: String(i) }))
  const subOptions = (cat?.groups ?? []).map((g, i) => ({ label: g.name || `Group ${i + 1}`, value: String(i) }))

  const infoContent = (
    <div>
      <div className="mb-2">Distribution of achieved ranks across the selected scope.</div>
      <ul className="list-disc pl-5 text-secondary">
        <li>Colors match rank colors for the opened difficulty.</li>
        <li>“Unranked” indicates scenarios not yet at the first rank.</li>
      </ul>
    </div>
  )

  return (
    <ChartBox
      title="Rank distribution"
      expandable={true}
      info={infoContent}
      actions={
        <Dropdown
          size="sm"
          label="Scope"
          value={level}
          onChange={(v) => setLevel((v as ScopeLevel) || 'all')}
          options={[
            { label: 'All scenarios', value: 'all' },
            { label: 'Category', value: 'category' },
            { label: 'Subcategory', value: 'subcategory' },
          ]}
        />
      }
      height={height}
    >
      <div className="h-full flex flex-col">
        {/* Reserve fixed space for secondary selectors to avoid layout shift */}
        <div className="mb-2 min-h-[34px] flex items-center gap-2 text-sm">
          {level !== 'all' && (
            <>
              <select
                className="min-w-0 px-2 py-1 rounded bg-surface-3 border border-primary"
                aria-label="Category"
                value={String(categoryIndex)}
                onChange={e => { setCatIdx(Number(e.target.value)); setSubIdx(0) }}
              >
                {catOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
              {level === 'subcategory' && (
                <select
                  className="min-w-0 px-2 py-1 rounded bg-surface-3 border border-primary"
                  aria-label="Subcategory"
                  value={String(groupIndex)}
                  onChange={e => setSubIdx(Number(e.target.value))}
                >
                  {subOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              )}
            </>
          )}
        </div>
        <div className="flex-1 min-h-0">
          {!scopeScenarios.length || !rankDefs.length ? (
            <div className="h-full flex items-center justify-center text-sm text-secondary">No data.</div>
          ) : (
            <div className="h-full grid grid-cols-2 grid-rows-1 items-center gap-4">
              <div className="relative min-w-0 h-full">
                <Doughnut data={data} options={options} />
              </div>
              <dl aria-label="Scenarios by achieved rank" className="max-h-full overflow-y-auto text-sm pr-2">
                {labels.map((label, index) => (
                  <div key={index} className="flex items-center gap-2 py-1">
                    <dt className="flex gap-2 items-center min-w-0">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: bgColors[index] }} />
                      <span className="truncate" title={label}>{label}</span>
                    </dt>
                    <dd className="ml-auto tabular-nums font-medium">{counts[index]}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
        </div>
      </div>
    </ChartBox>
  )
}
