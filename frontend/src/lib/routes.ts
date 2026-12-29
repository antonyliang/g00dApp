// In-app link targets, so the query-parameter contracts between pages live in one
// place rather than being spelled out at each navigate() call.

/**
 * The Sessions tab with a scenario pre-selected, landing on its "Progress (all)"
 * view.
 *
 * `SessionDetail` reads the parameter, sets the globally-scoped selected
 * scenario, and strips it from the URL again.
 */
export function sessionsScenarioPath(scenario: string): string {
  return `/sessions?scenario=${encodeURIComponent(scenario)}`
}

/** The Scenarios tab with a scenario pre-selected in its list. */
export function scenariosScenarioPath(scenario: string): string {
  return `/scenarios?scenario=${encodeURIComponent(scenario)}`
}
