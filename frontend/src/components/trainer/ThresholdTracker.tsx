import { Check, GripVertical, Settings2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useUIState } from '../../hooks/useUIState'
import { useTrainingProgress } from '../../hooks/useTrainingProgress'
import { useScenarioRankOverlay } from '../../hooks/useScenarioRankOverlay'
import type { BenchmarkRowIndex, BenchmarkRowRef } from '../../lib/trainer/benchmarkRefs'
import { scenarioSummary } from '../../lib/trainer/summary'
import type { useThresholdTracker } from '../../hooks/useThresholdTracker'
import { formatNumber, normalizeScenarioKey } from '../../lib/utils'
import {
  DEFAULT_TARGET_RATIO,
  recalibrateGoals,
  type ProgressWindow,
} from '../../lib/trainer/tracker'
import { detectScoring, type ScoringOverride } from '../../lib/trainer/scoring'
import type { TargetMode } from '../../lib/benchmarks/target'
import { Button } from '../shared/Button'
import { ConfirmModal } from '../shared/ConfirmModal'
import { Modal } from '../shared/Modal'
import { RankScrollControls } from './RankScrollControls'
import { ScenarioBlock } from './ScenarioBlock'

type ThresholdTrackerProps = {
  tracker: ReturnType<typeof useThresholdTracker>
  window: ProgressWindow | null
  menuIndex: BenchmarkRowIndex
  sessionPlayCounts: ReadonlyMap<string, number>
  renderRanks: (rows: readonly BenchmarkRowRef[], activeKey: string) => ReactNode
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
  renderRanks,
  menuIndex,
  sessionPlayCounts,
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
  const [showSettings, setShowSettings] = useState(false)
  // Untracking throws a scenario's goals away, so it asks first. Held here
  // rather than per-block so one dialog serves every row.
  const [pendingUntrack, setPendingUntrack] = useState<string | null>(null)
  // Resetting a scenario cannot be undone (its earlier plays never count again),
  // so it asks first too.
  const [pendingReset, setPendingReset] = useState<string | null>(null)
  const [allGoals, setAllGoals] = useUIState('trainer:allGoals', false)
  const [selected, setSelected] = useUIState<string>('trainer:activeScenario', '')
  const rankViewport = useRef<HTMLDivElement>(null)

  // Native HTML5 drag-and-drop: the row being dragged and the row under the
  // cursor. Held here rather than per-row so the drop indicator can render on a
  // row that is not the one holding the grab handle.
  const [dragIndex, setDragIndex] = useState<number | null>(null)
  const [overIndex, setOverIndex] = useState<number | null>(null)
  const endDrag = () => { setDragIndex(null); setOverIndex(null) }

  const { progresses, runsByName } = useTrainingProgress(tracked, window)

  const detected = useMemo(() => new Map(
    Array.from(runsByName, ([name, runs]) => [name, detectScoring(runs)]),
  ), [runsByName])
  const modeByName = useMemo(() => new Map<string, TargetMode>(
    Array.from(detected, ([name, mode]) => [name, overrides?.get(normalizeScenarioKey(name)) ?? (mode === 'decay' ? 'decay' : 'raw')]),
  ), [detected, overrides])

  // A goal starts with no target; the default is written in once the scenario has
  // a high score to take DEFAULT_TARGET_RATIO of. Doing it here rather than in
  // computeTrackedProgress is what freezes the bar: the value is persisted, so a
  // later PB never moves it.
  const pbByName = useMemo(
    () => new Map(progresses.map(p => [p.name, p.personalBest])),
    [progresses],
  )
  const needsSeeding = progresses.some(
    p => p.personalBest != null && p.goals.some(({ goal }) => goal.threshold == null || (goal.seedRatio == null && !goal.manualBaseline)),
  )
  useEffect(() => {
    if (needsSeeding && overrides) seedTargets(pbByName, defaultRatio, modeByName)
  }, [needsSeeding, overrides, pbByName, seedTargets, defaultRatio, modeByName])

  const canRecalibrate = overrides != null && recalibrateGoals(tracked, pbByName, modeByName) !== tracked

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

  const active = progressByName.get(selected) ?? progresses[0]
  const overlay = useScenarioRankOverlay(active?.name ?? '', 'trainer:showRanks')
  const match = active && menuIndex.byScenario.get(normalizeScenarioKey(active.name))
    ?.find(ref => ref.scenario.thresholds?.length && ref.ranks.length)
  const historyRanks = overlay.scoreRanks
    ? { ...overlay.scoreRanks, label: overlay.benchName ?? 'Benchmark' }
    : match ? {
      ranks: match.ranks, thresholds: match.scenario.thresholds,
      label: [match.benchLabel, match.difficultyName].filter(Boolean).join(' · '),
    } : undefined
  const activeButton = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!allGoals) activeButton.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [active?.name, tracker.menuRevision, allGoals])

  const showClearedAt = clearedAt != null && clearedAt === window?.from
  const latchedCount = progresses.reduce(
    (n, p) => n + p.goals.filter(g => g.achievedAt != null).length,
    0,
  )

  return (
    <section aria-label="Training progress">
      <div className={`grid items-start gap-4 lg:gap-7 ${allGoals ? 'grid-cols-1' : 'md:grid-cols-[minmax(16rem,34%)_minmax(0,1fr)]'}`}>
        <aside className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 px-2 py-2 text-secondary">
            <h2 className="text-sm font-semibold tracking-normal grow">Scenarios</h2>
            {tracked.length > 0 && <button type="button"
              className="text-xs border border-primary rounded px-2 py-1 enabled:hover:text-primary disabled:opacity-50"
              disabled={!canRecalibrate}
              title="Update all targets in this menu using each goal’s original percentage and the latest personal bests"
              onClick={() => tracker.recalibrate(pbByName, modeByName)}>
              Recalibrate
            </button>}
            {tracked.length > 0 && <button type="button" aria-pressed={allGoals}
              onClick={() => setAllGoals(!allGoals)}
              className="text-xs whitespace-nowrap border border-primary rounded px-2 py-1 hover:text-primary aria-pressed:text-primary aria-pressed:font-semibold aria-pressed:border-accent">
              All goals
            </button>}
            <span className="text-xs">{progresses.filter(p => p.complete).length} / {tracked.length} complete</span>
            <button className="p-1 rounded hover:bg-surface-3 hover:text-primary" onClick={() => setShowSettings(true)}
              title="Training Progress settings" aria-label="Training Progress settings">
              <Settings2 size={16} />
            </button>
          </div>
          {showClearedAt && <p className="text-secondary text-xs mx-2 mb-2">Counting plays since {formatClearedAt(clearedAt)}</p>}
          <ol className={allGoals
            ? 'grid grid-cols-[repeat(auto-fill,minmax(min(100%,23rem),1fr))] gap-x-5'
            : 'overflow-y-auto max-h-72 md:max-h-[clamp(21rem,calc(100vh-19rem),52rem)]'}>
            {progresses.map((p, i) => {
              const { qualified, required } = scenarioSummary(p)
              const scenarioKey = normalizeScenarioKey(p.name)
              const sessionPlays = sessionPlayCounts.get(scenarioKey) ?? 0
              const scoring = overrides?.get(scenarioKey) ?? detected.get(p.name)
              const isActive = p === active
              const dropClass = dragIndex == null || overIndex !== i || i === dragIndex ? ''
                : i > dragIndex ? 'border-b-accent' : 'border-t border-t-accent'
              return (
                <li key={p.name}
                  className={`flex items-center border-b border-primary border-l-[3px] text-sm ${
                    isActive ? 'border-l-[var(--shell-accent)] rounded-lg bg-[var(--shell-bg)] text-[var(--shell-text)]'
                      : 'border-l-transparent hover:bg-surface-3'
                  } ${dragIndex === i ? 'opacity-40' : ''} ${dropClass}`}
                  onDragOver={e => { e.preventDefault(); setOverIndex(i) }}
                  onDrop={e => {
                    e.preventDefault()
                    if (dragIndex != null) {
                      setSelected(active.name)
                      reorder(dragIndex, i)
                    }
                    endDrag()
                  }}
                >
                  <span draggable className="cursor-grab active:cursor-grabbing opacity-60 hover:opacity-100 pl-1 py-3 pr-0.5"
                    title={`Drag to reorder ${p.name}`}
                    onDragStart={e => { e.dataTransfer.setData('text/plain', p.name); setDragIndex(i) }}
                    onDragEnd={endDrag}>
                    <GripVertical size={15} />
                  </span>
                  <button className="flex flex-1 gap-2.5 items-start text-left py-3 pr-3 min-w-0"
                    ref={isActive ? activeButton : undefined}
                    aria-label={`Select ${p.name}`} aria-pressed={isActive}
                    onClick={() => setSelected(p.name)}>
                    <span className="tabular-nums text-xs leading-5 opacity-75">{String(i + 1).padStart(2, '0')}</span>
                    <span className="flex-1 min-w-0">
                      <span className="flex items-baseline gap-2">
                        <strong className="flex-1 min-w-0 break-words text-[15px] font-semibold">{p.name}</strong>
                        <span title="All plays this session" className={`text-xs tabular-nums shrink-0 ${isActive ? 'text-[var(--shell-muted)]' : 'text-secondary'}`}>
                          {sessionPlays} {sessionPlays === 1 ? 'play' : 'plays'}
                        </span>
                        <span className={`text-xs shrink-0 ${isActive ? 'text-[var(--shell-muted)]' : 'text-secondary'}`}>
                          {scoring === 'decay' ? 'Gauntlet' : scoring === 'raw' ? '60 s' : 'Unknown'}
                        </span>
                        {p.goals.length > 1 && (
                          <span className={`tabular-nums text-sm shrink-0 ${isActive ? 'text-[var(--shell-accent)]' : p.complete ? 'text-success' : 'text-secondary'}`}
                            title={`${qualified} of ${required} qualifying runs`}>
                            {p.complete ? <Check size={17} aria-label="All goals met" /> : `${qualified} / ${required}`}
                          </span>
                        )}
                      </span>
                      <span className="mt-1.5 grid gap-y-1.5 text-sm tabular-nums">
                        {p.goals.map(g => (
                          <span key={g.goal.id} className={`grid grid-cols-[minmax(4.5rem,35%)_minmax(0,1fr)_auto] items-center gap-2 ${g.complete ? 'text-success' : ''}`}>
                            <span>{g.goal.cm360 == null ? 'Any' : `${formatNumber(g.goal.cm360)} cm`}</span>{' '}
                            <span>{g.threshold == null ? 'No target yet' : `≥ ${formatNumber(g.threshold)}`}</span>{' '}
                            <span className="inline-flex items-center gap-1 font-semibold" title={`${g.qualified} of ${g.goal.required} qualifying runs`}>
                              {g.complete && <Check size={14} aria-label="Complete" />}
                              {g.qualified} / {g.goal.required}
                            </span>
                          </span>
                        ))}
                      </span>
                    </span>
                  </button>
                </li>
              )
            })}
          </ol>
        </aside>
        {active ? (
          <ScenarioBlock
            key={tracker.menuRevision + ':' + active.name}
            historyRanks={historyRanks}
            progress={active}
            thresholdRatio={defaultRatio}
            runs={runsByName.get(active.name)}
            ready={overrides != null && runsByName.has(active.name)}
            detected={detected.get(active.name) ?? 'unknown'}
            override={overrides?.get(normalizeScenarioKey(active.name)) ?? 'auto'}
            onOverride={mode => onOverride(active.name, mode)}
            onAddGoal={() => addGoalFor(active.name, active.personalBest, defaultRatio, modeByName.get(active.name) ?? 'raw')}
            onRemoveGoal={goalId => removeGoalFor(active.name, goalId)}
            onUpdateGoal={(goalId, patch) => updateGoalFor(active.name, goalId, patch)}
            onReopenGoal={goalId => reopenGoal(active.name, goalId, Date.now())}
            onResetProgress={() => setPendingReset(active.name)}
            onRemove={() => setPendingUntrack(active.name)}
          />
        ) : (
          <div className="rounded-2xl border border-primary bg-surface-2 p-8 lg:p-12">
            <h2 className="text-xl font-semibold tracking-tight">Build your training menu</h2>
            <p className="text-sm text-secondary mt-2 max-w-lg">
              Choose “Add scenarios” to set your score targets and sensitivity goals, or open a saved menu from “My menus”.
            </p>
          </div>
        )}
      </div>

      {active && menuIndex.refs.length > 0 && <section className="mt-5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-semibold truncate">Menu benchmarks</h3>
          <RankScrollControls viewport={rankViewport} />
        </div>
        <div tabIndex={0} role="region" aria-label="Training menu ranks" ref={rankViewport} className="overflow-x-auto">
          <div className="w-full min-w-max">
            {renderRanks(menuIndex.refs, normalizeScenarioKey(active.name))}
          </div>
        </div>
      </section>}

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
            editable target. The preview above the chart updates when you change the threshold.
            Existing goals keep their saved scores. Leave cm/360 blank to accept plays at any sensitivity.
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
    </section>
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
