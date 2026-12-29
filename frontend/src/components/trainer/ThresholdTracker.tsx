import { Monitor } from './Monitor'
import { Settings2 } from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useOpenInSessions } from '../../hooks/useOpenInSessions'
import type { useThresholdTracker } from '../../hooks/useThresholdTracker'
import { normalizeScenarioKey } from "../../lib/utils"
import {
  computeTrackedProgress,
  DEFAULT_TARGET_RATIO,
  type ProgressWindow,
  type ScenarioRun,
} from '../../lib/trainer/tracker'
import { detectScoring, type ScoringOverride } from '../../lib/trainer/scoring'
import type { TargetMode } from '../../lib/benchmarks/target'
import { Button } from '../shared/Button'
import { ConfirmModal } from '../shared/ConfirmModal'
import { Modal } from '../shared/Modal'
import { PinnedRow } from './PinnedRow'
import { ScenarioBlock } from './ScenarioBlock'
import { useTrackedRuns } from './useTrackedRuns'

type ThresholdTrackerProps = {
  tracker: ReturnType<typeof useThresholdTracker>
  window: ProgressWindow | null
  /**
   * Extra content for a scenario's block, rendered below its goals. The Trainer
   * page uses it for that scenario's benchmark rows; passing an opaque node keeps
   * benchmark data out of this component entirely.
   */
  extrasFor?: (scenarioName: string, mode: TargetMode) => ReactNode
  /** Controls for the header row, right of the summary and left of the gear. */
  headerSlot?: ReactNode
  /**
   * Fraction of a scenario's high score a fresh goal opens at when it has no
   * existing goal to clone a target from — the threshold the user has selected.
   * Defaults to the tracker's own default when the page does not supply one.
   */
  defaultRatio?: number
  /** Null until saved settings arrive. Seeding before then could freeze a raw target. */
  overrides: ReadonlyMap<string, TargetMode> | null
  onOverride: (scenario: string, mode: ScoringOverride) => Promise<void>
}

export function ThresholdTracker({
  tracker,
  window,
  extrasFor,
  headerSlot,
  defaultRatio = DEFAULT_TARGET_RATIO,
  overrides,
  onOverride,
}: ThresholdTrackerProps) {
  const {
    tracked,
    clearedAt,
    untrack,
    reorder,
    addGoalFor,
    removeGoalFor,
    updateGoalFor,
    reopenGoal,
    seedTargets,
    latchAchieved,
    resetAchievements,
    resetScenarioProgress,
    clearAll,
    clearProgress,
    resetClearedProgress,
  } = tracker
  const [monitor, setMonitor] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  // Untracking throws a scenario's goals away, so it asks first. Held here
  // rather than per-block so one dialog serves every row.
  const [pendingUntrack, setPendingUntrack] = useState<string | null>(null)
  // Resetting a scenario cannot be undone (its earlier plays never count again),
  // so it asks first too.
  const [pendingReset, setPendingReset] = useState<string | null>(null)
  const openInSessions = useOpenInSessions()

  // Native HTML5 drag-and-drop: the row being dragged and the row under the
  // cursor. Held here rather than per-row so the drop indicator can render on a
  // row that is not the one holding the grab handle.
  const [dragIndex, setDragIndex] = useState<number | null>(null)
  const [overIndex, setOverIndex] = useState<number | null>(null)
  const endDrag = () => { setDragIndex(null); setOverIndex(null) }

  const names = useMemo(() => tracked.map(t => t.name), [tracked])
  const runsByName = useTrackedRuns(names)

  const detected = useMemo(() => new Map(
    Array.from(runsByName, ([name, runs]) => [name, detectScoring(runs)]),
  ), [runsByName])
  const modeByName = useMemo(() => new Map<string, TargetMode>(
    Array.from(detected, ([name, mode]) => [name, overrides?.get(normalizeScenarioKey(name)) ?? (mode === 'decay' ? 'decay' : 'raw')]),
  ), [detected, overrides])

  const progresses = useMemo(
    () => tracked.map(t => computeTrackedProgress(t, runsByName.get(t.name) ?? [], window)),
    [tracked, runsByName, window],
  )

  // A goal starts with no target; the default is written in once the scenario has
  // a high score to take DEFAULT_TARGET_RATIO of. Doing it here rather than in
  // computeTrackedProgress is what freezes the bar: the value is persisted, so a
  // later PB never moves it.
  const pbByName = useMemo(
    () => new Map(progresses.map(p => [p.name, p.personalBest])),
    [progresses],
  )
  const needsSeeding = progresses.some(
    p => p.personalBest != null && p.goals.some(g => g.goal.threshold == null),
  )
  useEffect(() => {
    if (needsSeeding && overrides) seedTargets(pbByName, defaultRatio, modeByName)
  }, [needsSeeding, overrides, pbByName, seedTargets, defaultRatio, modeByName])

  // Latch the plays that completed each goal so later plays go to looser goals
  // without reshuffling the completion during this session.
  const progressByName = useMemo(
    () => new Map(progresses.map(p => [p.name, p])),
    [progresses],
  )
  const needsLatching = progresses.some(
    p => p.goals.some(g => g.complete && g.achievedAt == null),
  )
  useEffect(() => {
    if (needsLatching) latchAchieved(progressByName, Date.now())
  }, [needsLatching, progressByName, latchAchieved])

  const completeCount = progresses.filter(p => p.complete).length
  const showClearedAt = clearedAt != null && clearedAt === window?.from
  const latchedCount = progresses.reduce(
    (n, p) => n + p.goals.filter(g => g.achievedAt != null).length,
    0,
  )

  if (monitor) {
    const latest = new Map<string, ScenarioRun>()
    if (window) for (const scenario of tracked) {
      for (const run of runsByName.get(scenario.name) ?? []) {
        if (run.ts >= Math.max(window.from, scenario.countsFrom ?? 0) && run.ts <= window.through &&
            run.ts > (latest.get(scenario.name)?.ts ?? 0)) latest.set(scenario.name, run)
      }
    }
    return <Monitor items={progresses} latest={latest} onClose={() => setMonitor(false)} />
  }

  return (
    <div className="space-y-2">
      <PinnedRow
        left={
          <>
            <div className="text-base font-medium text-primary">Training Progress</div>
            {tracked.length > 0 && (
              <span className="text-secondary text-sm" title="Scenarios with every goal complete in this period">
                · {completeCount}/{tracked.length} complete
              </span>
            )}
            {/* Without this, a cleared window looks like lost progress. */}
            {showClearedAt && (
              <span className="text-secondary text-xs" title="Progress was cleared; only later plays count">
                · since {formatClearedAt(clearedAt)}
              </span>
            )}
          </>
        }
        right={
          <>
            <Button disabled={!tracked.length} onClick={() => setMonitor(true)}>Monitor</Button>
            {headerSlot}
            <button
              className="p-1 rounded hover:bg-surface-3 text-primary"
              onClick={() => setShowSettings(true)}
              title="Training Progress settings"
            >
              <Settings2 size={18} />
            </button>
          </>
        }
      />

      {tracked.length === 0 ? (
        <div className="text-sm text-secondary border border-primary rounded p-3">
          Choose “Add scenarios” to build your menu. You can also right-click a scenario on the Benchmarks tab and choose
          “Add to trainer”, or hit “Track” on the Scenarios tab.
        </div>
      ) : (
        <div className="border border-primary rounded divide-y divide-primary">
          {progresses.map((p, i) => (
            <ScenarioBlock
              key={tracker.menuRevision + ":" + p.name}
              progress={p}
              ready={overrides != null && runsByName.has(p.name)}
              detected={detected.get(p.name) ?? 'unknown'}
              override={overrides?.get(normalizeScenarioKey(p.name)) ?? 'auto'}
              onOverride={mode => onOverride(p.name, mode)}
              dropHint={dragIndex != null && overIndex === i && overIndex !== dragIndex
                ? (i > dragIndex ? 'below' : 'above')
                : null}
              isDragging={dragIndex === i}
              onDragStart={() => setDragIndex(i)}
              onDragOverRow={() => setOverIndex(i)}
              onDropRow={() => {
                if (dragIndex != null) reorder(dragIndex, i)
                endDrag()
              }}
              onDragEnd={endDrag}
              onAddGoal={() => addGoalFor(p.name, p.personalBest, defaultRatio, modeByName.get(p.name) ?? 'raw')}
              onRemoveGoal={goalId => removeGoalFor(p.name, goalId)}
              onUpdateGoal={(goalId, patch) => updateGoalFor(p.name, goalId, patch)}
              onReopenGoal={goalId => reopenGoal(p.name, goalId, Date.now())}
              onResetProgress={() => setPendingReset(p.name)}
              onRemove={() => setPendingUntrack(p.name)}
              onOpenScenario={() => openInSessions(p.name)}
              extra={extrasFor?.(p.name, modeByName.get(p.name) ?? 'raw')}
            />
          ))}
        </div>
      )}

      <Modal
        isOpen={showSettings}
        onClose={() => setShowSettings(false)}
        title="Training Progress Settings"
        width="480px"
        height="auto"
      >
        <div className="p-4 space-y-4">
          <div className="text-sm text-secondary">
            Tracked scenarios and goals persist across restarts. Play counts and completions
            reset at the end of the selected period. New goals use the selected threshold
            ({Math.round(defaultRatio * 100)}%) and the scenario's personal best to set an
            editable target. Leave cm/360 blank to accept plays at any sensitivity.
          </div>
          <div className="text-sm text-secondary">
            Each play counts toward the strictest goal it clears that still has room.
            Goals with a sensitivity requirement take priority, followed by higher score targets.
            Reopen a completed goal to count only plays from that point on.
          </div>

          <div className="flex items-center justify-between gap-3">
            <div className="text-sm text-primary">
              Clear progress
              <div className="text-secondary text-xs">
                {showClearedAt
                  ? `Counting plays since ${formatClearedAt(clearedAt)}.`
                  : 'Clears all current play counts and completed goals.'}
              </div>
            </div>
            <div className="shrink-0 flex items-center gap-2">
              {showClearedAt && (
                <Button variant="ghost" onClick={() => resetClearedProgress()}>
                  Undo
                </Button>
              )}
              <Button
                variant="primary"
                disabled={tracked.length === 0}
                onClick={() => { clearProgress(Date.now()); setShowSettings(false) }}
              >
                Clear progress
              </Button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3">
            <div className="text-sm text-primary">
              Reset completed goals
              <div className="text-secondary text-xs">
                Reopens {latchedCount === 0
                  ? 'any completed goal'
                  : `all ${latchedCount} completed goal${latchedCount === 1 ? '' : 's'}`}, clearing
                their plays so they count only plays from now on.
              </div>
            </div>
            <Button
              variant="primary"
              disabled={latchedCount === 0}
              onClick={() => { resetAchievements(Date.now(), window); setShowSettings(false) }}
            >
              Reset completed
            </Button>
          </div>

          <div className="flex items-center justify-between gap-3">
            <div className="text-sm text-primary">
              Clear all tracked scenarios
              <div className="text-secondary text-xs">
                Removes all {tracked.length} tracked scenario{tracked.length === 1 ? '' : 's'}.
              </div>
            </div>
            <Button
              variant="danger"
              disabled={tracked.length === 0}
              onClick={() => { clearAll(); setShowSettings(false) }}
            >
              Clear all
            </Button>
          </div>
        </div>
      </Modal>

      {pendingReset != null && (
        <ConfirmModal
          onClose={() => setPendingReset(null)}
          onConfirm={() => resetScenarioProgress(pendingReset, Date.now())}
          title="Reset scenario progress"
          confirmLabel="Reset progress"
          message={
            <>
              Reset progress for <span className="text-primary">{pendingReset}</span>?
              Its play count and completed goals are cleared, and only plays from now on count.
              This can't be undone. Its goals and other scenarios are untouched.
            </>
          }
        />
      )}

      {pendingUntrack != null && (
        <ConfirmModal
          onClose={() => setPendingUntrack(null)}
          onConfirm={() => untrack(pendingUntrack)}
          title="Stop tracking scenario"
          confirmLabel="Stop tracking"
          message={
            <>
              Stop tracking <span className="text-primary">{pendingUntrack}</span> and discard
              {goalsPhrase(progressByName.get(pendingUntrack)?.goals.length ?? 0)}?
              Its scores and benchmark progress are untouched.
            </>
          }
        />
      )}
    </div>
  )
}

/** " its goal" / " all 3 of its goals", for the untrack confirmation. */
function goalsPhrase(n: number): string {
  return n === 1 ? ' its goal' : ` all ${n} of its goals`
}

/** Wall-clock time of a cleared-progress cutoff; the date is never useful here. */
function formatClearedAt(ts: number): string {
  return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}
