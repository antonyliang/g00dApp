import type { ScenarioRecord } from '../types/ipc'
import { mergeScenarioSnapshot, orderedScenarios, upsertScenario } from './sessions'

export type SessionState = {
  scenarios: ScenarioRecord[]
  newScenarios: number
  sessionGapMinutes: number
}
export type SessionAction =
  | { type: 'set' | 'merge'; items: ScenarioRecord[] }
  | { type: 'add' | 'update'; item: ScenarioRecord }
  | { type: 'incNew' | 'resetNew' }
  | { type: 'setGap'; minutes: number }

export const initialSessionState: SessionState = { scenarios: [], newScenarios: 0, sessionGapMinutes: 20 }
export function sessionReducer(state: SessionState, action: SessionAction): SessionState {
  switch (action.type) {
    case 'set': return { ...state, scenarios: orderedScenarios(action.items) }
    case 'merge': return { ...state, scenarios: mergeScenarioSnapshot(action.items, state.scenarios) }
    case 'add':
    case 'update': return { ...state, scenarios: upsertScenario(state.scenarios, action.item) }
    case 'incNew': return { ...state, newScenarios: state.newScenarios + 1 }
    case 'resetNew': return { ...state, newScenarios: 0 }
    case 'setGap': return { ...state, sessionGapMinutes: Number.isFinite(action.minutes) ? Math.max(1, Math.floor(action.minutes)) : state.sessionGapMinutes }
  }
}
