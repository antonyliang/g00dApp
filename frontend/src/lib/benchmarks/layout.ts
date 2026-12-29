// Shared layout constants for benchmark progress UIs
export const SCENARIO_DEFAULT_WIDTH = 220
export const SCENARIO_MIN_WIDTH = 140
export const SCENARIO_MAX_WIDTH = 600

export const PADDING_COL_WIDTH = 10
export const THRESHOLD_COL_WIDTH = 64
export const NOTES_COL_WIDTH = 20
export const HISTORY_COL_WIDTH = 20
export const PLAYS_COL_WIDTH = 50
export const SCORE_COL_WIDTH = 80
export const ENERGY_COL_WIDTH = 90

export const RANK_MIN_WIDTH = 120
export const RANK_MAX_GROWTH_FACTOR = 2

// Scenario column for a benchmark row rendered inline inside a Trainer goal
// block. Fixed rather than resizable: the drag handle lives in the table header
// those rows do not have, and a fixed width is what keeps the left-hand tracks of
// every block aligned under one shared horizontal scroller.
export const INLINE_SCENARIO_COL_WIDTH = 180

export const FILL_FALLBACK_COLOR = 'var(--chart-neutral)'
