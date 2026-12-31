import type { ScenarioRecord } from '../types/ipc'
import { mergeScenarioSnapshot, orderedScenarios, upsertScenario } from './sessions'

export type SessionState = {
  scenarios: ScenarioRecord[]
  sessionGapMinutes: number
}
export type SessionAction =
  | { type: 'set' | 'merge'; items: ScenarioRecord[] }
  | { type: 'add'; item: ScenarioRecord }
  | { type: 'setGap'; minutes: number }

export const initialSessionState: SessionState = { scenarios: [], sessionGapMinutes: 20 }
export function sessionReducer(state: SessionState, action: SessionAction): SessionState {
  switch (action.type) {
    case 'set': return { ...state, scenarios: orderedScenarios(action.items) }
    case 'merge': return { ...state, scenarios: mergeScenarioSnapshot(action.items, state.scenarios) }
    case 'add': return { ...state, scenarios: upsertScenario(state.scenarios, action.item) }
    case 'setGap': return { ...state, sessionGapMinutes: Number.isFinite(action.minutes) ? Math.max(1, Math.floor(action.minutes)) : state.sessionGapMinutes }
  }
}
