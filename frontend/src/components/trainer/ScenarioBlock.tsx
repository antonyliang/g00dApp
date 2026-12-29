import { CircleHelp, History, Play, Plus, RotateCcw, Timer, Trash2, X, Zap } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { scenariosScenarioPath } from '../../lib/routes'
import { LaunchScenario } from '../../../wailsjs/go/main/App'
import { Button } from '../shared/Button'
import type { ScoringOverride, ScoringType } from '../../lib/trainer/scoring'
import { scenarioSummary, type HistoryRanks } from '../../lib/trainer/summary'
import { defaultTargetFor, type GoalPatch, type ScenarioRun, type TrackedProgress } from '../../lib/trainer/tracker'
import { GoalRow } from './GoalRow'
import { ScoreTrend } from './ScoreTrend'

type ScenarioBlockProps = {
  historyRanks?: HistoryRanks
  progress: TrackedProgress
  thresholdRatio: number
  runs: readonly ScenarioRun[] | undefined
  detected: ScoringType
  override: ScoringOverride
  ready: boolean
  onOverride: (formula: ScoringOverride) => Promise<void>
  onAddGoal: () => void
  onRemoveGoal: (goalId: string) => void
  onUpdateGoal: (goalId: string, patch: GoalPatch) => void
  onReopenGoal: (goalId: string) => void
  onResetProgress: () => void
  onRemove: () => void
}

export function ScenarioBlock({
  historyRanks, progress, thresholdRatio, runs, detected, override, ready, onOverride,
  onAddGoal, onRemoveGoal, onUpdateGoal, onReopenGoal, onResetProgress, onRemove,
}: ScenarioBlockProps) {
  const { name, goals, personalBest, playCount } = progress
  const { current, targets, qualified, required } = scenarioSummary(progress)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(false)
  const [launching, setLaunching] = useState(false)
  const [launchError, setLaunchError] = useState('')

  async function play() {
    setLaunching(true)
    setLaunchError('')
    try { await LaunchScenario(name) }
    catch (reason) { setLaunchError(`Could not open ${name} in KovaaK’s. ${String(reason)}`) }
    finally { setLaunching(false) }
  }

  const scoring = override === 'auto' ? detected : override
  const preview = ready ? defaultTargetFor(personalBest, thresholdRatio, scoring === 'decay' ? 'decay' : 'raw') : null
  const Icon = scoring === 'decay' ? Zap : scoring === 'raw' ? Timer : CircleHelp
  const label = detected === 'decay' ? 'Gauntlet' : detected === 'raw' ? '60s · raw' : 'Unknown (raw)'

  return (
    <article aria-label="Active scenario" className="bg-surface-2 border border-primary rounded-2xl p-4 lg:p-6 min-w-0">
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="flex items-center gap-2.5 flex-auto min-w-0">
          <h2 className="text-xl leading-tight tracking-normal font-semibold break-words min-w-0">{name}</h2>
          <Button type="button" variant="accent" className="shrink-0" disabled={launching} onClick={play}
            aria-label={`Play ${name} in KovaaK’s`}>
            <Play size={15} fill="currentColor" />{launching ? 'Opening…' : 'Play'}
          </Button>
          <Link to={scenariosScenarioPath(name)} title="View scenario history" aria-label="View scenario history"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-primary px-3 py-1.5 text-[13px] leading-5 font-semibold hover:bg-hover hover:border-secondary">
            <History size={15} />History
          </Link>
        </div>
        <label
          className={`inline-flex items-center gap-1.5 rounded-md text-xs font-semibold py-1.5 px-2 ${
            scoring === 'decay' ? 'bg-[color-mix(in_srgb,var(--warning)_14%,transparent)] text-warning'
              : scoring === 'raw' ? 'bg-surface-3 text-secondary' : 'bg-surface-3 text-secondary'
          }`}
          title="Scoring for new targets. Existing targets stay fixed until edited."
        >
          <Icon size={14} aria-hidden />
          <select className="bg-transparent" aria-label={`Scoring for ${name}`} disabled={!ready || saving} value={override}
            onChange={async event => {
              const value = event.target.value
              if (value !== 'auto' && value !== 'raw' && value !== 'decay') return
              setSaving(true)
              setError(false)
              try { await onOverride(value) }
              catch { setError(true) }
              finally { setSaving(false) }
            }}>
            <option className="bg-surface-2 text-primary" value="auto">Auto · {label}</option>
            <option className="bg-surface-2 text-primary" value="raw">Raw</option>
            <option className="bg-surface-2 text-primary" value="decay">Gauntlet</option>
          </select>
        </label>
        <button type="button" onClick={onRemove} title={`Stop tracking ${name}`}
          className="inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm text-secondary hover:bg-surface-3 hover:text-danger">
          <Trash2 size={15} />Remove scenario
        </button>
      </div>
      {launchError && (
        <div role="alert" className="flex items-center gap-2 text-sm text-danger mt-2">
          {launchError}
          <button type="button" aria-label="Dismiss launch error" onClick={() => setLaunchError('')}><X size={16} /></button>
        </div>
      )}
      {error && <p role="alert" className="text-sm text-danger mt-2">Couldn’t save scoring</p>}
      {runs ? <ScoreTrend runs={runs} target={current?.threshold ?? targets[0] ?? null} targets={targets} overlay={historyRanks}
        preview={preview} thresholdRatio={thresholdRatio} personalBest={personalBest} />
        : <p role="status" className="text-sm text-secondary py-6">Waiting for score history…</p>}

      <div className="pt-4 mt-5 border-t border-primary text-sm">
        <div className="flex items-center gap-2 mb-3 flex-wrap">
          <h3 className="text-base font-semibold grow">Qualifying runs</h3>
          <span className="text-secondary text-xs tabular-nums"
            title={`${playCount} play${playCount === 1 ? '' : 's'} counted in this period, at any sensitivity`}>
            {qualified} of {required} complete · {playCount} {playCount === 1 ? 'play' : 'plays'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs font-medium">
          <button className="inline-flex items-center gap-1 rounded-md bg-surface-3 px-2 py-1.5 disabled:opacity-50"
            disabled={!ready || saving} onClick={onAddGoal} title={`Add another goal for ${name}`}>
            <Plus size={14} />Add goal
          </button>
          <button className="ml-auto inline-flex items-center gap-1 text-secondary hover:text-primary"
            onClick={onResetProgress} aria-label={`Reset progress for ${name}`}>
            <RotateCcw size={14} />Reset progress
          </button>
        </div>
        <div className="mt-3 space-y-3">
          {goals.map(g => (
            <GoalRow
              key={g.goal.id}
              goal={g}
              canRemove={goals.length > 1}
              onRemove={() => onRemoveGoal(g.goal.id)}
              onUpdate={patch => onUpdateGoal(g.goal.id, patch)}
              onReopen={() => onReopenGoal(g.goal.id)}
            />
          ))}
        </div>
      </div>
    </article>
  )
}
