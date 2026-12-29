import { LaunchScenario } from '../../../wailsjs/go/main/App'
import { Play, CircleHelp, Timer, Zap, GripVertical, Plus, RotateCcw, X } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import type { ScoringOverride, ScoringType } from '../../lib/trainer/scoring'
import type { GoalPatch, TrackedProgress } from '../../lib/trainer/tracker'
import { formatNumber } from '../../lib/utils'
import { GoalRow } from './GoalRow'
import { PinnedRow } from './PinnedRow'

type ScenarioBlockProps = {
  progress: TrackedProgress
  detected: ScoringType
  override: ScoringOverride
  ready: boolean
  onOverride: (formula: ScoringOverride) => Promise<void>
  /** Which edge to draw the drop indicator on, or null when this row is not a target. */
  dropHint: 'above' | 'below' | null
  isDragging: boolean
  onDragStart: () => void
  onDragOverRow: () => void
  onDropRow: () => void
  onDragEnd: () => void
  onAddGoal: () => void
  onRemoveGoal: (goalId: string) => void
  onUpdateGoal: (goalId: string, patch: GoalPatch) => void
  onReopenGoal: (goalId: string) => void
  onResetProgress: () => void
  onRemove: () => void
  onOpenScenario: () => void
  /**
   * Rendered below every goal. The merged Trainer view puts this scenario's
   * benchmark rows here when it has been played this session; an opaque node
   * keeps the benchmark data out of the tracker's prop chain entirely.
   */
  extra?: ReactNode
}

export function ScenarioBlock({
  progress,
  detected,
  override,
  ready,
  onOverride,
  dropHint,
  isDragging,
  onDragStart,
  onDragOverRow,
  onDropRow,
  onDragEnd,
  onAddGoal,
  onRemoveGoal,
  onUpdateGoal,
  onReopenGoal,
  onResetProgress,
  onRemove,
  onOpenScenario,
  extra,
}: ScenarioBlockProps) {
  const { name, goals, personalBest, playCount } = progress
  // Only the handle is draggable, so text selection and the inputs inside the
  // row keep working normally.
  const [launchError, setLaunchError] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(false)
  const scoring = override === 'auto' ? detected : override
  const Icon = scoring === 'decay' ? Zap : scoring === 'raw' ? Timer : CircleHelp
  const label = detected === 'decay' ? 'Gauntlet' : detected === 'raw' ? '60s' : 'Unknown (raw)'
  const [handleHeld, setHandleHeld] = useState(false)

  return (
    <div
      className={`px-3 py-2 text-sm ${isDragging ? 'opacity-40' : ''} ${
        dropHint === 'above' ? 'border-t-2 border-t-accent' : ''
      } ${dropHint === 'below' ? 'border-b-2 border-b-accent' : ''}`}
      draggable={handleHeld}
      onDragStart={onDragStart}
      // preventDefault marks this row as a valid drop target; without it the
      // browser refuses the drop and fires no onDrop at all.
      onDragOver={e => { e.preventDefault(); onDragOverRow() }}
      onDrop={e => { e.preventDefault(); onDropRow() }}
      onDragEnd={() => { setHandleHeld(false); onDragEnd() }}
    >
      <PinnedRow
        left={
          <>
            <span
              className="shrink-0 cursor-grab active:cursor-grabbing p-0.5 -ml-1 rounded text-secondary hover:text-primary hover:bg-surface-3"
              onMouseDown={() => setHandleHeld(true)}
              onMouseUp={() => setHandleHeld(false)}
              title={`Drag to reorder ${name}`}
              aria-label={`Drag to reorder ${name}`}
            >
              <GripVertical size={14} />
            </span>
            <button
              className="min-w-0 truncate text-primary hover:underline text-left"
              onClick={onOpenScenario}
              title={`${name} — open in Sessions`}
            >
              {name}
            </button>
            <button className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-on-accent bg-accent"
              aria-label={`Play ${name} in KovaaK’s`}
              onClick={async () => {
                setLaunchError('')
                try { await LaunchScenario(name) }
                catch (error) { setLaunchError(String(error)) }
              }}>
              <Play size={12} /> Play
            </button>
            <label
              className="inline-flex items-center gap-1 shrink-0 text-xs"
              title="Scoring for new targets. Existing targets stay fixed and can be edited below."
            >
              <Icon size={14} aria-hidden className={scoring === 'decay' ? 'text-amber-400' : scoring === 'raw' ? 'text-sky-400' : 'text-secondary'} />
              <select
                className="rounded bg-surface-2 text-primary py-0.5"
                aria-label={`Scoring for ${name}`}
                disabled={!ready || saving}
                value={override}
                onChange={async event => {
                  const value = event.target.value
                  if (value !== 'auto' && value !== 'raw' && value !== 'decay') return
                  setSaving(true)
                  setError(false)
                  try { await onOverride(value) }
                  catch { setError(true) }
                  finally { setSaving(false) }
                }}
              >
                <option value="auto">Auto · {label}</option>
                <option value="raw">Raw</option>
                <option value="decay">Gauntlet</option>
              </select>
            </label>
            {error && <span role="alert">Couldn’t save scoring</span>}
            <span className="text-secondary text-xs shrink-0">
              PB {personalBest != null ? formatNumber(personalBest) : '—'}
            </span>
            <span
              className="text-secondary text-xs shrink-0 tabular-nums"
              title={`${playCount} play${playCount === 1 ? '' : 's'} counted in this period, at any sensitivity`}
            >
              · {playCount} play{playCount === 1 ? '' : 's'}
            </span>
            {progress.complete && (
              <span className="text-emerald-400 text-xs shrink-0">all goals met</span>
            )}
          </>
        }
        right={
          <>
            <button
              className="inline-flex items-center gap-1 text-xs px-1.5 py-0.5 rounded text-secondary hover:text-primary hover:bg-surface-3"
              disabled={!ready || saving}
              onClick={onAddGoal}
              title={`Add another goal for ${name}`}
            >
              <Plus size={12} />goal
            </button>
            <button
              className="inline-flex items-center gap-1 text-xs px-1.5 py-0.5 rounded text-secondary hover:text-primary hover:bg-surface-3"
              onClick={onResetProgress}
              title={`Reset progress for ${name}`}
              aria-label={`Reset progress for ${name}`}
            >
              <RotateCcw size={12} />Reset progress
            </button>
            <button
              className="p-1 rounded hover:bg-surface-3 text-secondary hover:text-primary"
              onClick={onRemove}
              title={`Stop tracking ${name}`}
              aria-label={`Stop tracking ${name}`}
            >
              <X size={14} />
            </button>
          </>
        }
      />

      {/* Pinned left so the goals stay put while the benchmark rows below them
          scroll sideways. */}
      <div className="sticky left-0 w-fit max-w-full mt-1 space-y-1">
        {goals.map(g => (
          <GoalRow
            // The seed writes a target in asynchronously, once a high score is
            // known. Folding that into the key remounts the row exactly on that
            // one transition, so its input drafts pick the seeded value up
            // without an effect racing whatever the user is typing. Latching
            // deliberately stays out of the key: it touches none of the drafted
            // fields, so it must not disturb them.
            key={`${g.goal.id}:${g.goal.threshold == null ? 'unseeded' : 'seeded'}`}
            goal={g}
            canRemove={goals.length > 1}
            onRemove={() => onRemoveGoal(g.goal.id)}
            onUpdate={patch => onUpdateGoal(g.goal.id, patch)}
            onReopen={() => onReopenGoal(g.goal.id)}
          />
        ))}
      </div>

      {launchError && <p role="alert" className="text-sm text-danger">Steam launch failed. {launchError}</p>}
      {extra}
    </div>
  )
}
