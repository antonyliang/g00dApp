import { Play, X } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { LaunchScenario } from '../../../wailsjs/go/main/App'
import { useUIState } from '../../hooks/useUIState'
import { scenarioSummary } from '../../lib/trainer/summary'
import type { TrackedProgress } from '../../lib/trainer/tracker'
import { formatNumber } from '../../lib/utils'

export function TrainingDock({ progresses, period }: {
  progresses: TrackedProgress[]
  period: 'today' | 'session'
}) {
  const [selection] = useUIState('trainer:activeScenario', '')
  const [menu] = useUIState('trainer:activeMenu', '')
  const [launching, setLaunching] = useState(false)
  const [error, setError] = useState('')
  const current = progresses.find(p => p.name === selection) ?? progresses[0]
  if (!current) return null
  const next = scenarioSummary(current).current
  const goals = progresses.flatMap(p => p.goals)
  const required = goals.reduce((total, g) => total + g.goal.required, 0)
  const qualified = goals.reduce((total, g) => total + g.qualified, 0)
  const percent = required ? Math.round(100 * qualified / required) : 0

  async function play() {
    setLaunching(true)
    setError('')
    try { await LaunchScenario(current.name) }
    catch (reason) { setError('Could not open ' + current.name + ' in KovaaK’s. ' + String(reason)) }
    finally { setLaunching(false) }
  }

  return (
    <footer aria-label="Active training" className="workspace-bar training-dock">
      <Link to="/trainer" className="flex items-center gap-3 min-w-0 flex-1" title="Return to training">
        <span className="dock-ring" style={{ background: `conic-gradient(var(--shell-accent) ${percent}%, var(--shell-border) 0)` }}>
          <span>{percent}%</span>
        </span>
        <span className="min-w-0">
          <span className="dock-label flex gap-1.5">
            <span className="truncate hidden md:block">{menu || 'Training menu'} ·</span>
            <span className="shrink-0">{qualified}/{required} hits {period === 'today' ? 'today' : 'this session'}</span>
          </span>
          <strong className="block truncate" title={current.name}>{current.name}</strong>
        </span>
      </Link>
      <div className="hidden sm:block">
        <span className="dock-label">Target</span>
        <strong>{next?.threshold == null ? 'Unset' : formatNumber(next.threshold)}</strong>
      </div>
      <div title="Set sensitivity in KovaaK’s">
        <span className="dock-label">In KovaaK’s</span>
        <strong>{current.complete ? 'Complete' : next?.goal.cm360 == null ? 'Any sensitivity' : formatNumber(next.goal.cm360) + ' cm/360'}</strong>
      </div>
      <button className="dock-play" disabled={launching} onClick={play} aria-label={`Play ${current.name} in KovaaK’s`}>
        <Play size={16} fill="currentColor" /> <span className="hidden sm:inline">{launching ? 'Opening…' : 'Play challenge'}</span>
      </button>
      {error && <div role="alert" className="absolute bottom-full right-4 mb-2 flex items-center gap-3 max-w-md p-3 bg-surface-2 border border-primary rounded-lg text-sm text-primary shadow-lg">
        {error}<button aria-label="Dismiss launch error" onClick={() => setError('')}><X size={16} /></button>
      </div>}
    </footer>
  )
}
