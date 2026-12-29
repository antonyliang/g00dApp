import { Check, RotateCcw, Trophy, X } from 'lucide-react'
import { useState } from 'react'
import {
  parseNumericInput,
  parseRequiredInput,
  type GoalPatch,
  type GoalProgress,
} from '../../lib/trainer/tracker'
import { formatNumber } from '../../lib/utils'
import { PlayChip } from './PlayChip'

const inputStyle = 'block mt-1 px-2 py-1.5 rounded-md border border-primary bg-surface text-sm text-primary tabular-nums'

type GoalRowProps = {
  goal: GoalProgress
  canRemove: boolean
  onRemove: () => void
  onUpdate: (patch: GoalPatch) => void
  onReopen: () => void
}

export function GoalRow({ goal, canRemove, onRemove, onUpdate, onReopen }: GoalRowProps) {
  const { threshold, qualified, pbCount, overflowCount, achievedAt, complete } = goal

  // Inputs keep their own draft text so partial edits ("4", "40") survive the
  // round-trip through the parsers, which would otherwise rewrite the field
  // mid-keystroke. Rows are keyed by goal id, so drafts never leak across goals.
  const [requiredDraft, setRequiredDraft] = useState(() => String(goal.goal.required))
  const [thresholdDraft, setThresholdDraft] = useState(
    () => (goal.goal.threshold != null ? String(goal.goal.threshold) : ''),
  )
  const [sensDraft, setSensDraft] = useState(
    () => (goal.goal.cm360 != null ? String(goal.goal.cm360) : ''),
  )

  return (
    <div className="flex items-center gap-2 flex-wrap border border-primary rounded-lg p-2">
      <div className="flex flex-wrap gap-2 items-end">
        <label className="text-xs text-secondary">Plays
          <input className={`${inputStyle} w-14`} inputMode="numeric" value={requiredDraft}
            onChange={e => { setRequiredDraft(e.target.value); onUpdate({ required: parseRequiredInput(e.target.value, goal.goal.required) }) }}
            onBlur={() => setRequiredDraft(String(parseRequiredInput(requiredDraft, goal.goal.required)))}
          />
        </label>
        <label className="text-xs text-secondary">Target score
          <input className={`${inputStyle} w-24`} inputMode="decimal" value={thresholdDraft}
            placeholder={threshold != null ? formatNumber(threshold) : 'score'}
            // Emptying the field mid-edit must not re-seed it from the current PB.
            onChange={e => {
              setThresholdDraft(e.target.value)
              const parsed = parseNumericInput(e.target.value)
              if (parsed != null) onUpdate({ threshold: parsed })
            }}
            onBlur={() => setThresholdDraft(threshold != null ? String(threshold) : '')}
          />
        </label>
        <label className="text-xs text-secondary">cm/360
          <input className={`${inputStyle} w-20`} inputMode="decimal" value={sensDraft} placeholder="Any"
            onChange={e => { setSensDraft(e.target.value); onUpdate({ cm360: parseNumericInput(e.target.value) }) }}
            onBlur={() => setSensDraft(goal.goal.cm360 == null ? '' : String(goal.goal.cm360))}
          />
        </label>
      </div>

      <span className={`shrink-0 tabular-nums ${complete ? 'text-success font-medium' : 'text-primary'}`}>
        {qualified}/{goal.goal.required}
      </span>

      {achievedAt != null && (
        <>
          <span
            className="shrink-0 inline-flex items-center gap-1 text-success text-xs"
            title={`Completed at ${formatAchievedAt(achievedAt)}. Stays complete until this period ends or you reopen it.`}
          >
            <Check size={12} />{formatAchievedAt(achievedAt)}
          </span>
          <button
            className="shrink-0 p-1 rounded hover:bg-surface-3 text-secondary hover:text-primary"
            onClick={onReopen}
            title="Reopen this goal: clear its plays and count only plays from now on"
            aria-label="Reopen this goal"
          >
            <RotateCcw size={12} />
          </button>
        </>
      )}

      {pbCount > 0 && (
        <span
          className="shrink-0 inline-flex items-center gap-1 text-warning text-xs"
          title={`${pbCount} qualifying personal best${pbCount === 1 ? '' : 's'}`}
        >
          <Trophy size={12} />{pbCount}
        </span>
      )}

      {overflowCount > 0 && (
        <span
          className="shrink-0 text-secondary text-xs"
          title={`${overflowCount} extra play${overflowCount === 1 ? '' : 's'} beyond this goal, with no looser goal left to count for`}
        >
          +{overflowCount}
        </span>
      )}

      <div className="flex items-center gap-1 flex-wrap min-w-0 grow">
        {goal.plays.length === 0 ? (
          <span className="text-secondary text-xs">no qualifying plays yet</span>
        ) : (
          goal.plays.map((p, i) => <PlayChip key={`${p.ts}-${i}`} play={p} />)
        )}
      </div>

      {canRemove && (
        <button
          className="shrink-0 p-1 rounded hover:bg-surface-3 text-secondary hover:text-primary"
          onClick={onRemove}
          title="Remove this goal"
          aria-label="Remove this goal"
        >
          <X size={12} />
        </button>
      )}
    </div>
  )
}

/** Wall-clock time a goal was completed; the date is rarely what you want here. */
function formatAchievedAt(ts: number): string {
  return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}
