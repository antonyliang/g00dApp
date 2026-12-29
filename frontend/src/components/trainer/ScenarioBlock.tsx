import { Check, CircleHelp, Plus, RotateCcw, Timer, Trash2, Zap } from 'lucide-react'
import { useState } from 'react'
import type { ScoringOverride, ScoringType } from '../../lib/trainer/scoring'
import { scenarioSummary } from '../../lib/trainer/summary'
import type { GoalPatch, ScenarioRun, TrackedProgress } from '../../lib/trainer/tracker'
import { formatNumber } from '../../lib/utils'
import { GoalRow } from './GoalRow'
import { PlayChip } from './PlayChip'
import { ScoreTrend } from './ScoreTrend'

type ScenarioBlockProps = {
  progress: TrackedProgress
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
  progress, runs, detected, override, ready, onOverride,
  onAddGoal, onRemoveGoal, onUpdateGoal, onReopenGoal, onResetProgress, onRemove,
}: ScenarioBlockProps) {
  const { name, goals, personalBest, playCount } = progress
  const { current, qualified, required } = scenarioSummary(progress)
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(false)
  const scoring = override === 'auto' ? detected : override
  const Icon = scoring === 'decay' ? Zap : scoring === 'raw' ? Timer : CircleHelp
  const label = detected === 'decay' ? 'Gauntlet' : detected === 'raw' ? '60s · raw' : 'Unknown (raw)'

  return (
    <article aria-label="Active scenario" className="bg-surface-2 border border-primary rounded-2xl p-4 lg:p-6 min-w-0">
      <div className="flex flex-wrap items-center gap-2.5">
        <h2 className="text-xl lg:text-2xl leading-tight tracking-tight font-semibold flex-auto break-words min-w-0">{name}</h2>
        <label
          className={`inline-flex items-center gap-1.5 rounded-md text-xs font-semibold py-1.5 px-2 ${
            scoring === 'decay' ? 'bg-[color-mix(in_srgb,var(--warning)_14%,transparent)] text-warning'
              : scoring === 'raw' ? 'bg-[var(--success-wash)] text-success' : 'bg-surface-3 text-secondary'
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
        <button onClick={() => setEditing(!editing)} aria-expanded={editing}
          className="text-sm border border-primary rounded-lg px-3 py-1.5 font-semibold hover:bg-surface-3">
          {editing ? 'Done' : 'Edit goals'}
        </button>
      </div>
      {error && <p role="alert" className="text-sm text-danger mt-2">Couldn’t save scoring</p>}
      {runs ? <ScoreTrend runs={runs} target={current?.threshold ?? null}
        seedRatio={current?.goal.seedRatio} personalBest={personalBest} />
        : <p role="status" className="text-sm text-secondary py-6">Waiting for score history…</p>}

      <div className="pt-4 mt-5 border-t border-primary text-sm">
        <div className="flex items-center gap-2 mb-3 flex-wrap">
          <h3 className="text-base font-semibold grow">Qualifying runs</h3>
          <span className="text-secondary text-xs tabular-nums"
            title={`${playCount} play${playCount === 1 ? '' : 's'} counted in this period, at any sensitivity`}>
            {qualified} of {required} complete · {playCount} {playCount === 1 ? 'play' : 'plays'}
          </span>
        </div>

        {editing ? (
          <div className="space-y-3">
            {goals.map(g => (
              <GoalRow
                // Remount only when a missing target is seeded, so drafts survive latching.
                key={`${g.goal.id}:${g.goal.threshold == null ? 'unseeded' : 'seeded'}`}
                goal={g}
                canRemove={goals.length > 1}
                onRemove={() => onRemoveGoal(g.goal.id)}
                onUpdate={patch => onUpdateGoal(g.goal.id, patch)}
                onReopen={() => onReopenGoal(g.goal.id)}
              />
            ))}
            <div className="flex flex-wrap items-center gap-4 text-xs font-medium">
              <button className="inline-flex items-center gap-1 rounded-md bg-surface-3 px-2 py-1.5 disabled:opacity-50"
                disabled={!ready || saving} onClick={onAddGoal} title={`Add another goal for ${name}`}>
                <Plus size={14} />Add goal
              </button>
              <button className="ml-auto inline-flex items-center gap-1 text-secondary hover:text-primary"
                onClick={onResetProgress} aria-label={`Reset progress for ${name}`}>
                <RotateCcw size={14} />Reset progress
              </button>
              <button className="inline-flex items-center gap-1 text-danger" onClick={onRemove}
                aria-label={`Stop tracking ${name}`} title={`Stop tracking ${name}`}>
                <Trash2 size={14} />Remove scenario
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9.5rem),1fr))] gap-2.5">
            {goals.map(g => (
              <div key={g.goal.id} className={`rounded-lg p-3 border space-y-2.5 ${g === current && !g.complete
                ? 'bg-[var(--success-wash)] border-success' : 'border-primary'}`}>
                <div className="flex items-center justify-between gap-1.5 tabular-nums flex-wrap">
                  <strong>{g.goal.cm360 == null ? 'Any' : `${formatNumber(g.goal.cm360)} cm/360`}</strong>
                  <span className="flex items-center gap-1">
                    {g.complete && <Check aria-label="Complete" size={14} className="text-success" />}
                    {g.qualified} / {g.goal.required}
                  </span>
                </div>
                <div role="progressbar" aria-label={`Goal at ${g.goal.cm360 == null ? 'any sensitivity' : g.goal.cm360 + ' cm/360'}`}
                  aria-valuemin={0} aria-valuemax={g.goal.required} aria-valuenow={g.qualified}
                  className="flex gap-1 h-1.5">
                  {g.goal.required <= 12
                    ? Array.from({ length: g.goal.required }, (_, i) =>
                      <span key={i} className={`grow rounded-full ${i < g.qualified ? 'bg-success' : 'bg-border-secondary'}`} />)
                    : <span className="w-full bg-border-secondary rounded-full">
                      <span className="block bg-success h-full rounded-full" style={{ width: `${100 * g.qualified / g.goal.required}%` }} />
                    </span>}
                </div>
                {g.threshold !== current?.threshold && <div className="text-secondary text-xs">Target {formatNumber(g.threshold)}</div>}
                {g.plays.length > 0 && (
                  <div className="flex items-center flex-wrap gap-1">
                    {g.plays.filter(p => !p.overflow).slice(-4).map((play, i) => <PlayChip key={i} play={play} />)}
                    {g.overflowCount > 0 && <span className="text-secondary text-xs" title="Extra qualifying plays">+{g.overflowCount}</span>}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </article>
  )
}
