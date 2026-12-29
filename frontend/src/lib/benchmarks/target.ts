/**
 * Per-scenario target formulas. Both are parameterised by the Trainer's active
 * threshold (a 0-1 fraction), so a scenario's target moves as the threshold
 * dropdown changes rather than being frozen into a freeform expression.
 */
export type TargetMode = 'raw' | 'decay'

export const TARGET_MODES: TargetMode[] = ['raw', 'decay']

/** Human-readable expression shown next to each option in the picker. */
export const TARGET_MODE_LABELS: Record<TargetMode, string> = {
  raw: 'Raw — max_score × threshold',
  decay: 'Decay — (2 − threshold) × max_score − 1000(1 − threshold)',
}

/**
 * Parse a stored `ScenarioNote.formula` string into a mode. Anything
 * unrecognised — empty, absent, or a legacy freeform formula — maps to `raw`,
 * which reproduces the historical `high_score × threshold` target.
 */
export function parseTargetMode(stored: string | undefined | null): TargetMode {
  return stored === 'decay' ? 'decay' : 'raw'
}

/** The target score for a scenario given its mode, high score, and threshold. */
export function computeTarget(mode: TargetMode, maxScore: number, threshold: number): number {
  switch (mode) {
    case 'raw':
      return maxScore * threshold
    case 'decay':
      return (2 - threshold) * maxScore - 1000 * (1 - threshold)
  }
}
