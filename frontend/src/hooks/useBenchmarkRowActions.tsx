import { ChartLine, NotebookPen, Target } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { ContextMenu } from '../components/shared/ContextMenu'
import { ScenarioHistoryModal } from '../components/benchmarks/ScenarioHistoryModal'
import { ScenarioNotesModal } from '../components/benchmarks/ScenarioNotesModal'
import { getSettings, saveScenarioNote } from '../lib/internal'
import type { ScoringOverride } from '../lib/trainer/scoring'
import { isTracked } from '../lib/trainer/tracker'
import type { RankDef, Settings } from '../types/ipc'
import { useOpenInSessions } from './useOpenInSessions'
import { useThresholdTracker } from './useThresholdTracker'

/**
 * The callbacks `BenchmarkScenarioRow` expects, named to match its props.
 *
 * `openHistory` and `handleContextMenu` take the benchmark's ranks as a third
 * argument the row does not supply — the row only knows its scenario's
 * thresholds, so whoever renders it binds the ranks in a closure.
 */
export type BenchmarkRowActions = {
  openNotes: (scenario: string) => void
  openHistory: (scenario: string, thresholds: number[], ranks: RankDef[]) => void
  handleContextMenu: (
    e: React.MouseEvent,
    scenario: string,
    thresholds: number[],
    ranks: RankDef[],
  ) => void
  openInSessions: (scenario: string) => void
}

/**
 * Everything a benchmark scenario row can open: the notes modal, the score
 * history modal, and the right-click menu.
 *
 * Hoisted out of the table so a page rendering many one-row grids fetches
 * settings once and hosts one set of overlays, rather than one per row. Settings
 * come back too because the row's numeric Target cell reads the per-scenario
 * target formula out of them. `seedRatio` is the threshold the page shows; "Add
 * to trainer" seeds the new goal's target from it.
 */
export function useBenchmarkRowActions(seedRatio?: number): {
  settings: Settings | null
  saveScoring: (scenario: string, mode: ScoringOverride) => Promise<void>
  actions: BenchmarkRowActions
  overlays: ReactNode
} {
  const openInSessions = useOpenInSessions()

  // "Add to trainer" writes into the shared Threshold Tracker list.
  const { tracked, track } = useThresholdTracker()

  const [settings, setSettings] = useState<Settings | null>(null)
  const [loadError, setLoadError] = useState(false)
  useEffect(() => {
    getSettings().then(setSettings).catch(() => setLoadError(true))
  }, [])

  const [notesState, setNotesState] = useState<
    { open: boolean, scenario: string, notes: string, sens: string, formula: string }
  >({ open: false, scenario: '', notes: '', sens: '', formula: '' })

  const openNotes = useCallback((scenario: string) => {
    const note = settings?.scenarioNotes?.[scenario]
    setNotesState({
      open: true,
      scenario,
      notes: note?.notes || '',
      sens: note?.sens || '',
      formula: note?.formula || '',
    })
  }, [settings])

  const saveNote = async (scenario: string, notes: string, sens: string, formula: string) => {
    await saveScenarioNote(scenario, notes, sens, formula)
    // Written through locally as well, so the Target cell picks up a new formula
    // without waiting on a settings refetch.
    setSettings(prev => prev ? ({
      ...prev,
      scenarioNotes: { ...prev?.scenarioNotes, [scenario]: { notes, sens, formula } },
    }) : prev)
  }

  const saveScoring = (scenario: string, mode: ScoringOverride) => {
    const note = settings?.scenarioNotes?.[scenario]
    return saveNote(scenario, note?.notes ?? '', note?.sens ?? '', mode === 'auto' ? '' : mode)
  }

  const [historyState, setHistoryState] = useState<
    { open: boolean, scenario: string, thresholds?: number[], ranks: RankDef[] }
  >({ open: false, scenario: '', ranks: [] })

  const openHistory = useCallback(
    (scenario: string, thresholds: number[], ranks: RankDef[]) =>
      setHistoryState({ open: true, scenario, thresholds, ranks }),
    [],
  )

  const [contextMenu, setContextMenu] = useState<
    { x: number, y: number, scenario: string, thresholds: number[], ranks: RankDef[] } | null
  >(null)

  const handleContextMenu = useCallback((
    e: React.MouseEvent,
    scenario: string,
    thresholds: number[],
    ranks: RankDef[],
  ) => {
    e.preventDefault()
    setContextMenu({ x: e.clientX, y: e.clientY, scenario, thresholds, ranks })
  }, [])

  const overlays = (
    <>
      {loadError && <p role="alert">Couldn’t load scoring settings. Reopen this page to retry.</p>}
      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          onClose={() => setContextMenu(null)}
          items={[
            {
              label: isTracked(tracked, contextMenu.scenario) ? 'Already in trainer' : 'Add to trainer',
              icon: <Target size={14} />,
              disabled: isTracked(tracked, contextMenu.scenario),
              onClick: () => track(contextMenu.scenario, seedRatio),
            },
            {
              label: 'Notes & Sensitivity',
              icon: <NotebookPen size={14} />,
              onClick: () => openNotes(contextMenu.scenario),
            },
            {
              label: 'View History',
              icon: <ChartLine size={14} />,
              onClick: () => openHistory(contextMenu.scenario, contextMenu.thresholds, contextMenu.ranks),
            },
          ]}
        />
      )}

      {notesState.open && (
        <ScenarioNotesModal
          isOpen={notesState.open}
          scenarioName={notesState.scenario}
          initialNotes={notesState.notes}
          initialSens={notesState.sens}
          initialFormula={notesState.formula}
          onClose={() => setNotesState(s => ({ ...s, open: false }))}
          onSave={(notes, sens, formula) => saveNote(notesState.scenario, notes, sens, formula)}
        />
      )}

      {historyState.open && (
        <ScenarioHistoryModal
          isOpen={historyState.open}
          scenarioName={historyState.scenario}
          onClose={() => setHistoryState(s => ({ ...s, open: false }))}
          ranks={historyState.ranks}
          thresholds={historyState.thresholds}
        />
      )}
    </>
  )

  // Stable identity, so a memoized row renderer is not re-rendered by this hook
  // alone — bar `openNotes`, which changes when settings land. A row renderer
  // that also takes `settings` re-renders on that anyway.
  const actions = useMemo<BenchmarkRowActions>(
    () => ({ openNotes, openHistory, handleContextMenu, openInSessions }),
    [openNotes, openHistory, handleContextMenu, openInSessions],
  )

  return { settings, actions, overlays, saveScoring }
}
