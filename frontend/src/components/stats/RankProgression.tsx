import { useMemo, useState } from 'react'
import { Line } from 'react-chartjs-2'
import { useBenchmarkData } from '../../hooks/useBenchmarkData'
import { useChartTheme } from '../../hooks/useChartTheme'
import { useOpenedBenchmarkProgress } from '../../hooks/useOpenedBenchmarkProgress'
import { usePageState } from '../../hooks/usePageState'
import { useUIState } from '../../hooks/useUIState'
import { dailyRanks, rankHistory, type RankMilestone } from '../../lib/analysis/rankHistory'
import { hasRegularRank } from '../../lib/benchmarks/regularRank'
import { rankLabel } from '../../lib/benchmarks/standing'
import { formatDate, formatDuration } from '../../lib/utils'
import type { Benchmark, RankDef, TrainingStats } from '../../types/ipc'
import { Dropdown } from '../shared/Dropdown'
import { SearchDropdown } from '../shared/SearchDropdown'
import { SegmentedControl } from '../shared/SegmentedControl'

type Props = { stats: TrainingStats; totalSeconds: number }
type View = 'timeline' | 'summary'

export function RankProgression({ stats, totalSeconds }: Props) {
  const { items, byId, favorites, loading, failed } = useBenchmarkData()
  const [openBenchId] = useUIState<string | null>('global:openBenchmark', null)
  const [savedFavorite, setSavedFavorite] = usePageState('rankBenchmark', '')
  const [override, setOverride] = useState<string>()
  const [view, setView] = useState<View>('summary')
  const options = items.filter(b => b.id === openBenchId || favorites.includes(b.id))
    .map(b => ({ value: b.id, label: b.title }))
  const id = options.find(o => o.value === (override ?? openBenchId))?.value
    ?? options.find(o => o.value === savedFavorite)?.value
    ?? options[0]?.value

  const selectBenchmark = (value: string) => {
    setOverride(value)
    if (favorites.includes(value)) setSavedFavorite(value)
  }

  return (
    <section className="bg-surface-2 rounded border border-primary p-3 space-y-3 text-xs text-secondary">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-sm font-medium text-primary mr-auto">Rank progression</h2>
        {id && <SearchDropdown ariaLabel="Rank benchmark" value={id} onChange={selectBenchmark}
          options={options} className="min-w-48 max-w-xs" />}
        {id && <SegmentedControl<View> value={view} onChange={setView}
          options={[{ label: 'Summary', value: 'summary' }, { label: 'Timeline', value: 'timeline' }]} />}
      </div>
      {loading ? <p>Loading benchmarks…</p> : failed ? <p>Couldn’t load benchmarks.</p> : !id
        ? <p>Open or favorite a benchmark in the Benchmarks tab to see your rank progression.</p>
        : <BenchmarkHistory key={id} id={id} bench={byId[id]} stats={stats} totalSeconds={totalSeconds} view={view} />}
    </section>
  )
}

function BenchmarkHistory({ id, bench, stats, totalSeconds, view }: Props & { id: string; bench: Benchmark; view: View }) {
  const { progress, difficulty, setDifficultyIndex, error } = useOpenedBenchmarkProgress({ id, bench })
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const first = stats.days[0].date
  const last = stats.days[stats.days.length - 1].date
  const from = start || first
  const to = end || last
  const history = useMemo(() => progress && difficulty
    ? rankHistory(stats.records, progress, bench, difficulty.difficultyName)
    : [], [stats.records, progress, bench, difficulty])
  const labels = ['Unranked', ...(progress?.ranks ?? []).flatMap(r => [rankLabel(r.name, false), rankLabel(r.name, true)])]
  const dateStyle = "ml-2 px-2 py-1 rounded bg-surface-2 border border-primary text-primary"

  return (
    <>
      <div className="flex flex-wrap gap-3 items-center">
        {difficulty && bench.difficulties.length > 1 && <Dropdown label="Difficulty" value={bench.difficulties.indexOf(difficulty)}
          onChange={v => setDifficultyIndex(Number(v))}
          options={bench.difficulties.map((d, value) => ({ label: d.difficultyName, value }))} />}
        {view === 'timeline' && <>
          <label>Start date<input type="date" className={dateStyle} min={first} max={last} value={from}
            onChange={e => setStart(e.target.value)} /></label>
          <label>End date<input type="date" className={dateStyle} min={first} max={last} value={to}
            onChange={e => setEnd(e.target.value)} /></label>
          {(start || end) && <button className="hover:underline text-primary" onClick={() => { setStart(''); setEnd('') }}>All time</button>}
        </>}
      </div>
      {error ? <p>Couldn’t load benchmark ranks. {error}</p> : !progress ? <p>Loading ranks…</p>
        : !progress.ranks?.length ? <p>No ranks available for this benchmark.</p>
        : view === 'summary' ? <RankSummary history={history} ranks={progress.ranks} totalSeconds={totalSeconds} />
        : from > to ? <p>Start date must be on or before end date.</p>
        : from < first || to > last ? <p>Choose dates between {formatDate(first)} and {formatDate(last)}.</p>
        : <RankTimeline history={history} labels={labels} start={from} end={to} />}
      <p>
        {difficulty && !hasRegularRank(bench.rankCalculation, difficulty.difficultyName)
          ? 'Only Complete ranks are available for this benchmark.'
          : 'Rank uses the benchmark’s scoring rules and shows the highest reached, even if a later personal best lowers it.'}
        {' Complete requires every scenario to reach that rank. Only personal bests in your local stats folder count.'}
        {view === 'summary' && ' Times include all scenarios since your first recorded run, excluding pauses.'}</p>
    </>
  )
}

function RankSummary({ history, ranks, totalSeconds }: { history: RankMilestone[]; ranks: RankDef[]; totalSeconds: number }) {
  const rows = [{ rank: 0, complete: false, date: '', seconds: 0 }, ...history]
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-right whitespace-nowrap tabular-nums">
        <thead><tr>
          <th className="text-left py-2">Rank</th><th>Reached</th><th>Since previous rank</th><th>Total to reach</th><th>Time in rank</th>
        </tr></thead>
        <tbody>
          {rows.map(({ rank, complete, date, seconds }, i) => (
            <tr key={`${rank}-${complete}`} className="border-t border-primary text-primary">
              <td className="text-left py-2">
                <span style={{ color: ranks[rank - 1]?.color }}>{rank ? rankLabel(ranks[rank - 1].name, complete) : 'Unranked'}</span>
                {i === rows.length - 1 && <span className="text-secondary ml-2">Highest</span>}
              </td>
              <td>{date ? formatDate(date) : '—'}</td>
              <td>{i ? '+' + formatDuration((seconds - rows[i - 1].seconds) * 1000) : '—'}</td>
              <td>{i ? formatDuration(seconds * 1000) : '—'}</td>
              <td>{formatDuration(((rows[i + 1]?.seconds ?? totalSeconds) - seconds) * 1000)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function RankTimeline({ history, labels, start, end }: { history: RankMilestone[]; labels: string[]; start: string; end: string }) {
  const colors = useChartTheme()
  const days = useMemo(() => dailyRanks(history, start, end), [history, start, end])
  return (
    <div className="relative h-60">
      <Line
        aria-label={`Daily rank from ${start} to ${end}, ending ${labels[days[days.length - 1].rank]}`}
        data={{
          labels: days.map(d => d.date),
          datasets: [{
            data: days.map(d => d.rank), stepped: 'before', borderColor: colors.accent, borderWidth: 2,
            pointBackgroundColor: colors.accent, pointRadius: days.map((d, i) => d.rank !== days[i - 1]?.rank ? 3 : 0),
          }],
        }}
        options={{
          responsive: true, maintainAspectRatio: false,
          interaction: { mode: 'index', intersect: false },
          plugins: {
            legend: { display: false },
            tooltip: { displayColors: false, callbacks: {
              title: ([item]) => formatDate(item.label),
              label: item => labels[days[item.dataIndex].rank],
            } },
          },
          scales: {
            x: { grid: { display: false }, ticks: { color: colors.textSecondary, maxRotation: 0, maxTicksLimit: 8 } },
            y: { min: 0, max: labels.length - 1, grid: { color: colors.grid },
              ticks: { color: colors.textSecondary, stepSize: 1, callback: value => labels[Number(value)] } },
          },
        }}
      />
    </div>
  )
}
