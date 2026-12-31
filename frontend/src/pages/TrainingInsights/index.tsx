import { useEffect, useId, useMemo, useState } from 'react'
import { ArrowUpRight, Check, Clock, ListPlus, Play, Plus, Trash2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button } from '../../components/shared/Button'
import { useFavoriteBenchmarkInsights } from '../../hooks/useFavoriteBenchmarkBadges'
import { rankTextColor } from '../../lib/benchmarks/ui'
import { useNow } from '../../hooks/useNow'
import { useRatingRuns } from '../../hooks/useRatingRuns'
import { useScenarioLaunch } from '../../hooks/useScenarioLaunch'
import { useScenarioModifiers } from '../../hooks/useScenarioModifiers'
import { useUIState } from '../../hooks/useUIState'
import { localDateKey } from '../../lib/analysis/training'
import { trainingInsights, trainingMenu, type InsightCategory, type TrainingInsight } from '../../lib/analysis/trainingInsights'
import { scenariosScenarioPath } from '../../lib/routes'
import { normalizeScenarioKey } from '../../lib/utils'
import { categories, field } from './categories'
import { MenuBuilder } from './MenuBuilder'
import { useMenuDestination } from './useMenuDestination'

// Snoozes store an expiry by insight ID. Dismissals store the last recorded
// play by scenario so a different category can't recommend it again.
type HiddenInsights = Record<string, number | string | null>
const scenarioPrefix = 'scenario:'

type Filter = 'top' | 'all' | 'hidden' | InsightCategory

export function TrainingInsightsPage() {
  const { runs, error } = useRatingRuns()
  const { badges, weaknesses } = useFavoriteBenchmarkInsights(runs)
  const { modifiers, overrides } = useScenarioModifiers()
  const now = useNow()
  const today = localDateKey(now)
  const insights = useMemo(() => runs ? trainingInsights(runs, today, modifiers, overrides, weaknesses) : [], [runs, today, modifiers, overrides, weaknesses])
  const latest = useMemo(() => {
    const dates = new Map<string, string>()
    for (const run of runs ?? []) {
      if (run.date.slice(0, 10) > today || !Number.isFinite(run.score)) continue
      const key = normalizeScenarioKey(run.name)
      if (run.date > (dates.get(key) ?? '')) dates.set(key, run.date)
    }
    return dates
  }, [runs, today])
  const played = new Set([...latest].filter(([, date]) => date.startsWith(today)).map(([key]) => key))
  const menu = useMenuDestination()
  const { play, launching, launchError } = useScenarioLaunch()
  const [hidden, setHidden] = useUIState<HiddenInsights>('insights:hidden', {})
  const [selectedFilter, setFilter] = useState<Filter>('top')
  const [choices, setChoices] = useState<Record<string, string>>({})
  const [selected, setSelected] = useState<string[]>([])
  const [building, setBuilding] = useState(false)

  // Older dismissals stored only a family/category ID and no play history.
  // Anchor those to the suggested scenario when the signal next appears.
  useEffect(() => {
    const next = { ...hidden }
    for (const item of insights) {
      if (hidden[item.id] !== null) continue
      delete next[item.id]
      const key = normalizeScenarioKey(item.name)
      next[scenarioPrefix + key] = latest.get(key)!
    }
    for (const [id, date] of Object.entries(hidden)) {
      if (typeof date === 'string' && (latest.get(id.slice(scenarioPrefix.length)) ?? '') > date) delete next[id]
    }
    if (Object.keys(hidden).some(id => !(id in next))) setHidden(next)
  }, [hidden, insights, latest, setHidden])

  if (error) return <p role="alert">Couldn’t read your training history. Check your stats directory in Settings. {error}</p>
  if (!runs) return <p role="status">Looking through your training history…</p>

  const visible: TrainingInsight[] = []
  const snoozes: TrainingInsight[] = []
  const dismissed = new Map<string, TrainingInsight>()
  for (const item of insights) {
    const until = hidden[item.id]
    const snoozed = typeof until === 'number' && until > now
    if (snoozed) snoozes.push(item)
    const variants: string[] = []
    for (const name of item.variants) {
      const id = scenarioPrefix + normalizeScenarioKey(name)
      if (typeof hidden[id] !== 'string') {
        variants.push(name)
        continue
      }
      // Show one Restore action per scenario, preferring its own evidence.
      if (!dismissed.has(id) || (item.name === name && dismissed.get(id)?.name !== name)) {
        dismissed.set(id, { ...item, id, variants: [name] })
      }
    }
    if (!snoozed && variants.includes(item.name)) visible.push({ ...item, variants })
  }
  const muted = [...dismissed.values(), ...snoozes]
  // A play or snooze expiry can empty the Hidden view.
  const filter = selectedFilter === 'hidden' && !muted.length ? 'top' : selectedFilter
  const recommended = trainingMenu(visible, 'balanced', 6, true)
  const rows = filter === 'top' ? recommended
    : filter === 'hidden' ? muted : filter === 'all' ? visible : visible.filter(item => item.category === filter)
  const chosen = visible.filter(item => selected.includes(item.id))
    .map(item => item.variants.includes(choices[item.id]) ? choices[item.id] : item.name)
  const pending = [...new Set(chosen.filter(name => !menu.present.has(normalizeScenarioKey(name))))]
  const filters: [Filter, string, number][] = [['top', 'Recommended', recommended.length], ['all', 'All', visible.length]]
  for (const key of Object.keys(categories) as InsightCategory[]) {
    const count = visible.filter(item => item.category === key).length
    if (count || key === filter) filters.push([key, categories[key].label, count])
  }
  if (muted.length) filters.push(['hidden', 'Hidden', muted.length])

  function hide(id: string, key: string, until: number | string) {
    if (selectedFilter !== filter) setFilter(filter)
    setHidden({ ...hidden, [key]: until })
    setSelected(selected.filter(key => key !== id))
  }

  function restore(id: string) {
    const next = { ...hidden }
    delete next[id]
    setHidden(next)
    if (muted.length === 1) setFilter('top')
  }

  function add(names: string[]) {
    menu.add(names)
    setBuilding(false)
    setSelected(selected.filter(id => {
      const item = visible.find(row => row.id === id)
      return item && !names.includes(choices[id] ?? item.name)
    }))
  }

  return <div className="flex h-full flex-col gap-3 overflow-auto text-sm">
    <header className="flex flex-wrap items-center justify-between gap-2">
      <div>
        <h2 className="text-xl font-semibold">Training Insights</h2>
        <p className="text-xs text-secondary">Updates after each play. Choose what to practice, then open your menu in Train.</p>
      </div>
      <Button variant="accent" disabled={!visible.length || !menu.valid} onClick={() => setBuilding(true)}>
        <ListPlus size={16} /> Build recommended menu
      </Button>
    </header>
    <div className="space-y-2 rounded-xl border border-primary bg-surface-2 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 font-medium">Add to
          <select className={field + ' max-w-60'} value={menu.destination} onChange={e => {
            menu.setDestination(e.target.value)
            menu.setStatus('')
          }}>
            <option value="current">{menu.active ? menu.active + ' (active)' : 'Current training list'}</option>
            {menu.menus.filter(m => m.name !== menu.active).map(m => <option key={m.name} value={'saved:' + m.name}>{m.name}</option>)}
            <option value="new">+ Create new menu</option>
          </select>
        </label>
        {menu.creating && <input className={field} maxLength={80} aria-label="New menu name" placeholder="New menu name"
          value={menu.draft} onChange={e => menu.setDraft(e.target.value)} />}
        {menu.creating && menu.taken && <span role="alert" className="text-danger">Name already in use</span>}
        {selected.length > 0 && <Button variant="ghost" onClick={() => setSelected([])}>Clear selection</Button>}
        <Button className="ml-auto" disabled={!pending.length || !menu.valid} onClick={() => add(pending)}>
          {pending.length ? 'Add ' + pending.length + ' to menu' : 'Add selected'}
        </Button>
        <Link to="/trainer" className="inline-flex items-center gap-1 px-2 font-semibold text-accent-light">Open in Train <ArrowUpRight size={14} /></Link>
      </div>
      <p role="status" className="text-xs text-secondary">{menu.status || (menu.creating
        ? 'Enter a unique name to save a new menu without switching your active session.'
        : 'Adds to the working list. Use Update in Train to keep changes in a saved plan.')}</p>
      {launchError}
    </div>
    <div className="min-h-48 flex-1 space-y-3 overflow-y-auto pb-4 pr-1">
      <div role="group" aria-label="Filter insights" className="flex flex-wrap gap-1">
        {filters.map(([key, title, count]) => <button key={key} aria-pressed={filter === key} onClick={() => setFilter(key)}
          className="rounded-lg px-3 py-1.5 text-xs font-semibold text-secondary hover:text-primary aria-pressed:bg-surface-3 aria-pressed:text-accent-light">
          {title} · {count}
        </button>)}
      </div>
      {!rows.length && <div className="rounded-xl border border-primary p-6">
        <h3 className="font-semibold">{insights.length ? 'No insights in this view' : 'Building your training history'}</h3>
        <p className="mt-2 text-secondary">{insights.length ? (muted.length ? 'Check All or Hidden to see other recommendations.' : 'Check All to see other recommendations.')
          : 'No clear signals yet. Short-term comparisons can start after 18 plays across two days. Sustained trends need at least six days with three plays each.'}</p>
        {!runs.length && <Link className="text-accent-light" to="/settings">Check your stats directory in Settings</Link>}
      </div>}
      <div className="grid gap-3 lg:grid-cols-2 2xl:grid-cols-3">
        {rows.map(item => {
          const { id, variants } = item
          const name = dismissed.has(id) ? variants[0] : variants.includes(choices[id]) ? choices[id] : item.name
          const ranks = badges.get(normalizeScenarioKey(name))
          const evidence = item.variantEvidence?.get(name) ?? item.evidence
          const present = menu.present.has(normalizeScenarioKey(name))
          const checked = selected.includes(id)
          const style = present ? 'border-primary grayscale opacity-60' : checked ? 'border-[var(--shell-accent)]' : 'border-primary'
          return <article key={id} className={'flex flex-col gap-3 rounded-xl border bg-surface-2 p-4 ' + style}>
            <div className="flex items-center justify-between gap-2">
              <InsightLabel category={item.category} reason={item.reason} />
              {filter !== 'hidden' && <input type="checkbox" className="size-4" aria-label={'Select ' + name}
                disabled={present} checked={checked && !present}
                onChange={e => setSelected(e.target.checked ? [...selected, id] : selected.filter(key => key !== id))} />}
            </div>
            <div className="flex-1">
              <div className="flex items-start justify-between gap-3">
                <h3 className="min-w-0 flex-1 break-words text-lg font-semibold">
                  <Link to={scenariosScenarioPath(name)} className="hover:text-accent-light hover:underline focus-visible:underline">{name}</Link>
                </h3>
                {ranks && <div className="flex min-w-0 max-w-[50%] flex-wrap justify-end gap-1.5 pt-0.5">
                  {ranks.map(({ id, title, rank }) => (
                    <strong key={id} title={title} style={{ color: rankTextColor(rank?.color) }}
                      className="max-w-full break-words rounded-md border border-primary bg-surface-3 px-2 py-0.5 text-xs font-semibold text-secondary">
                      {rank?.name ?? 'Unranked'}
                    </strong>
                  ))}
                </div>}
              </div>
              <p className="mt-1 whitespace-pre-line leading-relaxed text-secondary">
                {name !== item.name && !item.variantEvidence && <span className="block">Evidence for {item.name}</span>}
                {evidence}
              </p>
            </div>
            {filter === 'hidden' ? <div className="flex items-center justify-between">
              <span className="text-xs text-secondary">{dismissed.has(id) ? 'Dismissed until played again' : 'Snoozed until ' + new Date(Number(hidden[id])).toLocaleDateString()}</span>
              <Button onClick={() => restore(id)}>Restore</Button>
            </div> : <>
              {variants.length > 1 && <label className="flex items-center gap-2 text-xs text-secondary">Practice
                <select className={field + ' flex-1'} value={name} onChange={e => {
                  setChoices({ ...choices, [id]: e.target.value })
                  setSelected(selected.filter(key => key !== id))
                }}>
                  {variants.map(v => <option key={v} value={v}>{v}{v === item.name ? ' (suggested)' : ''}</option>)}
                </select>
              </label>}
              <div className="flex flex-wrap items-center gap-2 border-t border-primary pt-3">
                <Button variant="primary" disabled={present || !menu.valid} onClick={() => add([name])}>
                  {present ? <><Check size={14} /> In menu</> : <><Plus size={14} /> Add to menu</>}
                </Button>
                <Button disabled={!!launching} onClick={() => play(name)}><Play size={13} />Play</Button>
                <div className="ml-auto flex items-center gap-1 text-secondary">
                  <button type="button" title="snooze for 7 days" aria-label="Snooze for 7 days"
                    className="rounded-lg p-2 hover:bg-surface-3 hover:text-primary" onClick={() => hide(id, id, now + 7 * 86400000)}>
                    <Clock aria-hidden size={16} />
                  </button>
                  <button type="button" title="Dismiss until played again" aria-label="Dismiss"
                    className="rounded-lg p-2 hover:bg-surface-3 hover:text-danger" onClick={() => {
                      const key = normalizeScenarioKey(name)
                      hide(id, scenarioPrefix + key, latest.get(key)!)
                    }}>
                    <Trash2 aria-hidden size={16} />
                  </button>
                </div>
              </div>
            </>}
          </article>
        })}
      </div>
      <details className="px-1 text-xs leading-relaxed text-secondary">
        <summary className="w-fit cursor-pointer">How recommendations work</summary>
        <p className="mt-2">Recommended shows up to six families ranked by the opportunity to improve, the strength of the evidence and how regularly and recently you trained each scenario. A longer absence lowers priority.</p>
        <p>Short-term signals compare your latest plays with earlier runs and account for your normal variation. Longer trends compare daily medians across two blocks of three to five training days. Relative weakness compares ranks within the same category and difficulty of a starred benchmark. Shorter gauntlet times count as improvement. These suggestions don’t predict rating gains.</p>
        <p>Recalibrate appears below 80% family confidence. The play count estimates how many plays would restore full confidence across one or more days. Each play adds ten percentage points to the estimate immediately. Aim Rating updates after midnight. Confidence starts fading again after 28 idle days. Each variant recovers separately, and the family uses the highest confidence among its established variants.</p>
        <p>Use All to compare signals for the same family. Select the scenario name to open its history. Use the clock to snooze a suggestion for seven days or the trash icon to hide that scenario across recommendations until you play it again. Restore it under Hidden while the signal is still present.</p>
      </details>
    </div>
    {building && <MenuBuilder insights={visible} today={played} unavailable={menu.present}
      destination={menu.label} onClose={() => setBuilding(false)} onAdd={add} />}
  </div>
}

function InsightLabel({ category, reason }: { category: InsightCategory; reason: string }) {
  const { icon: Icon, label, color } = categories[category]
  const tooltipId = useId()
  const [open, setOpen] = useState(false)
  return <span className="relative" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
    <span tabIndex={0} aria-describedby={open ? tooltipId : undefined}
      className={'flex cursor-help items-center gap-2 text-xs font-semibold ' + color}
      onFocus={() => setOpen(true)} onBlur={() => setOpen(false)}
      onKeyDown={event => { if (event.key === 'Escape') setOpen(false) }}>
      <Icon aria-hidden size={16} />{label}
    </span>
    {open && <span id={tooltipId} role="tooltip" className="absolute left-0 top-full z-10 w-64 max-w-[75vw] pt-1">
      <span className="block rounded-lg border border-secondary bg-surface-3 px-3 py-2 text-xs leading-relaxed text-primary shadow-lg">{reason}</span>
    </span>}
  </span>
}
