import type { ChartOptions } from 'chart.js';
import { useMemo } from 'react';
import { Doughnut } from 'react-chartjs-2';
import { scenariosIn, scenariosInCategory } from '../../lib/benchmarks/progress'
import { rankCounts } from '../../lib/benchmarks/rankAnalysis'
import { useChartTheme } from '../../hooks/useChartTheme';
import { usePageState } from '../../hooks/usePageState';
import { tooltipColors } from '../../lib/chartOptions';
import { CHART_DECIMALS } from '../../lib/constants';
import { formatNumber } from '../../lib/utils';
import type { Benchmark, BenchmarkProgress } from '../../types/ipc';
import { ChartBox } from '../shared/ChartBox';
import { Dropdown } from '../shared/Dropdown';

type RankDistributionDonutProps = {
  bench: Benchmark
  progress: BenchmarkProgress
  difficultyIndex: number
}

export function RankDistributionDonut({ bench, progress, difficultyIndex }: RankDistributionDonutProps) {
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
    if (level === 'all') return scenariosIn(progress)
    if (!cat) return []
    if (level === 'category') return scenariosInCategory(cat)
    return cat.groups?.[groupIndex]?.scenarios ?? []
  }, [progress, level, cat, groupIndex])

  const ranks = useMemo(() => {
    const counts = rankCounts(scopeScenarios, rankDefs.length)
    return [{ name: 'Unranked', color: theme.neutral }, ...rankDefs]
      .map((rank, index) => ({ ...rank, count: counts[index] }))
      .filter(rank => rank.count > 0)
  }, [scopeScenarios, rankDefs, theme.neutral])

  const data = useMemo(() => {
    const colors = ranks.map(rank => rank.color)
    return {
      labels: ranks.map(rank => rank.name),
      datasets: [{
        label: 'Scenarios by achieved rank',
        data: ranks.map(rank => rank.count),
        backgroundColor: colors,
        borderColor: colors,
        borderWidth: 1,
      }],
    }
  }, [ranks])

  const options = useMemo<ChartOptions<'doughnut'>>(() => ({
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: {
        ...tooltipColors(theme),
        callbacks: {
          label: ctx => `${ctx.label}: ${formatNumber(ctx.parsed, CHART_DECIMALS.numTooltip)}`,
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
      height={360}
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
          {!ranks.length || !rankDefs.length ? (
            <div className="h-full flex items-center justify-center text-sm text-secondary">No data.</div>
          ) : (
            <div className="h-full grid grid-cols-2 grid-rows-1 items-center gap-4">
              <div className="relative min-w-0 h-full">
                <Doughnut data={data} options={options} />
              </div>
              <dl aria-label="Scenarios by achieved rank" className="max-h-full overflow-y-auto text-sm pr-2">
                {ranks.map(({ name, color, count }, index) => (
                  <div key={index} className="flex items-center gap-2 py-1">
                    <dt className="flex gap-2 items-center min-w-0">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: color }} />
                      <span className="truncate" title={name}>{name}</span>
                    </dt>
                    <dd className="ml-auto tabular-nums font-medium">{count}</dd>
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
