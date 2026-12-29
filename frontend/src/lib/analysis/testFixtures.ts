import type { Session } from '../../types/domain'
import type { ScenarioRecord } from '../../types/ipc'

export const NOW = Date.UTC(2026, 9, 24, 12)

export function run(score: number, timestamp = NOW, scenario = 'A', stats: Record<string, unknown> = {}): ScenarioRecord {
  return {
    filePath: `${scenario}-${timestamp}-${score}`,
    fileName: `${scenario} - test.csv`,
    stats: { Scenario: scenario, Score: score, Accuracy: 0.8, 'Real Avg TTK': 0.2, Duration: 60, 'Date Played': new Date(timestamp).toISOString(), ...stats },
    events: [],
  }
}

export function session(scores: number[], end = NOW, scenario = 'A'): Session {
  const items = scores.map((score, i) => run(score, end - i * 60000, scenario))
  return { id: `session-${end}`, start: new Date(end - Math.max(0, scores.length - 1) * 60000).toISOString(), end: new Date(end).toISOString(), items }
}
