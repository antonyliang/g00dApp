import { describe, expect, it } from 'vitest'
import { NOW, session } from '../analysis/testFixtures'
import {
  achievementApplies,
  addGoal,
  addTracked,
  assignPlays,
  clearAchievements,
  clearGoalAchievement,
  clearScenarioProgress,
  computeTrackedProgress,
  defaultTargetFor,
  isTracked,
  latchAchievedGoals,
  makeGoal,
  matchesGoal,
  matchesSens,
  nextGoalId,
  parseNumericInput,
  parseRequiredInput,
  rankGoalsByStrictness,
  recalibrateGoals,
  removeGoal,
  removeTracked,
  reorderTracked,
  restartCompletedGoals,
  seedMissingTargets,
  sessionProgressWindow,
  updateGoal,
  type AchievedPlay,
  type ScenarioRun,
  type TrackedProgress,
  type TrackedScenario,
  type TrackerGoal,
} from './tracker'

const scenario = (name: string, goals = [makeGoal('g1')]): TrackedScenario => ({ name, goals })

const run = (score: number, ts: number, cm360: number | null = null): ScenarioRun =>
  ({ score, ts, cm360 })

/** A play as banked on a completed goal. */
const banked = (
  score: number,
  ts: number,
  cm360: number | null = null,
  isPB = false,
): AchievedPlay => ({ score, ts, cm360, isPB })

/** A goal carrying a completion receipt. */
const latchedGoal = (
  id: string,
  patch: Partial<Omit<TrackerGoal, 'id' | 'achieved'>>,
  plays: AchievedPlay[],
  at = 5000,
): TrackerGoal => makeGoal(id, { ...patch, achieved: { at, plays } })

const progressFrom = (tracked: TrackedScenario, runs: ScenarioRun[], from: number | null) =>
  computeTrackedProgress(tracked, runs, from == null ? null : { from, through: Infinity })

const progressMap = (...ps: TrackedProgress[]) => new Map(ps.map(p => [p.name, p]))

const ids = (goals: readonly TrackerGoal[]) =>
  rankGoalsByStrictness(goals).map(i => goals[i].id)

describe('addTracked', () => {
  it('adds a scenario seeded with one blank goal', () => {
    expect(addTracked([], 'Tile Frenzy')).toEqual([
      {
        name: 'Tile Frenzy',
        goals: [{ id: 'g1', threshold: null, required: 2, cm360: null, achieved: null, countsFrom: null }],
      },
    ])
  })

  it('ignores a scenario that is already tracked', () => {
    const list = [scenario('Tile Frenzy')]
    expect(addTracked(list, 'Tile Frenzy')).toBe(list)
  })

  it('ignores blank names and trims the ones it keeps', () => {
    expect(addTracked([], '   ')).toEqual([])
    expect(addTracked([], '  Pasu Voltaic  ')[0].name).toBe('Pasu Voltaic')
  })

  it('keeps the threshold selected when tracking, so a later score seeds at that ratio', () => {
    const tracked = addTracked([], 'S', 0.9)
    expect(tracked[0].goals[0].seedRatio).toBe(0.9)
    // The user switches to 80% before the first score arrives.
    expect(seedMissingTargets(tracked, new Map([['S', 100]]), 0.8)[0].goals[0].threshold).toBe(90)
  })

  it('leaves the ratio to seeding time when tracked from a view with no threshold', () => {
    const tracked = addTracked([], 'S')
    expect(tracked[0].goals[0]).not.toHaveProperty('seedRatio')
    expect(seedMissingTargets(tracked, new Map([['S', 100]]), 0.8)[0].goals[0].threshold).toBe(80)
  })

  it('does not mutate the input list', () => {
    const list = [scenario('A')]
    addTracked(list, 'B')
    expect(list).toHaveLength(1)
  })
})

describe('reorderTracked', () => {
  const list = [scenario('A'), scenario('B'), scenario('C'), scenario('D')]
  const names = (l: readonly TrackedScenario[]) => l.map(t => t.name)

  it('moves an item down, shifting the rest up', () => {
    expect(names(reorderTracked(list, 0, 2))).toEqual(['B', 'C', 'A', 'D'])
  })

  it('moves an item up, shifting the rest down', () => {
    expect(names(reorderTracked(list, 3, 1))).toEqual(['A', 'D', 'B', 'C'])
  })

  it('moves to the ends', () => {
    expect(names(reorderTracked(list, 0, 3))).toEqual(['B', 'C', 'D', 'A'])
    expect(names(reorderTracked(list, 3, 0))).toEqual(['D', 'A', 'B', 'C'])
  })

  it('returns the same list for a no-op move', () => {
    expect(reorderTracked(list, 2, 2)).toBe(list)
  })

  it('returns the same list for out-of-range indices', () => {
    expect(reorderTracked(list, -1, 2)).toBe(list)
    expect(reorderTracked(list, 0, 4)).toBe(list)
    expect(reorderTracked(list, 9, 0)).toBe(list)
    expect(reorderTracked([], 0, 0)).toEqual([])
  })

  it('does not mutate the list it is given', () => {
    reorderTracked(list, 0, 3)
    expect(names(list)).toEqual(['A', 'B', 'C', 'D'])
  })

  it('preserves the moved scenario by reference', () => {
    expect(reorderTracked(list, 0, 2)[2]).toBe(list[0])
  })
})

describe('removeTracked / isTracked', () => {
  it('removes only the named scenario', () => {
    expect(removeTracked([scenario('A'), scenario('B')], 'A')).toEqual([scenario('B')])
  })

  it('reports membership', () => {
    expect(isTracked([scenario('A')], 'A')).toBe(true)
    expect(isTracked([scenario('A')], 'B')).toBe(false)
  })
})

describe('nextGoalId', () => {
  it('starts at g1 and increments past the highest existing id', () => {
    expect(nextGoalId([])).toBe('g1')
    expect(nextGoalId([makeGoal('g1'), makeGoal('g4')])).toBe('g5')
  })

  it('ignores ids that do not fit the pattern', () => {
    expect(nextGoalId([makeGoal('custom')])).toBe('g1')
  })
})

describe('goal editing', () => {
  it('appends a new goal with a fresh id', () => {
    const next = addGoal([scenario('A')], 'A', null, 0.95, 'raw')
    expect(next[0].goals.map(g => g.id)).toEqual(['g1', 'g2'])
  })

  it('uses the selected percentage and normal goal defaults', () => {
    const source = makeGoal('g1', { threshold: 120, required: 3, cm360: 42, countsFrom: 5000 })
    const list = [scenario('A', [source])]
    const result = addGoal(list, 'A', 200, 0.85, 'raw')
    expect(result[0].goals[0]).toBe(source)
    expect(result[0].goals[1]).toEqual({
      id: 'g2', threshold: 170, seedRatio: 0.85, required: 2, cm360: null, achieved: null, countsFrom: null,
    })
  })

  it('uses the scenario formula and starts without a completion receipt', () => {
    const source = latchedGoal('g1', { threshold: 10, required: 1 }, [banked(10, 100)])
    const result = addGoal([scenario('A', [source])], 'A', 800, 0.9, 'decay')
    expect(result[0].goals[1]).toMatchObject({ threshold: 780, achieved: null })
    expect(result[0].goals[0]).toBe(source)
  })

  it('remembers each new goal’s selection until the first score is available', () => {
    const added = addGoal([scenario('A')], 'A', null, 0.85, 'raw')
    const both = addGoal(added, 'A', null, 0.9, 'raw')
    expect(both[0].goals.map(g => g.threshold)).toEqual([null, null, null])
    const saved = JSON.parse(JSON.stringify(both))
    const seeded = seedMissingTargets(saved, new Map([['A', 200]]), 0.95)
    expect(seeded[0].goals.map(g => g.threshold)).toEqual([190, 170, 180])
    expect(seedMissingTargets(seeded, new Map([['A', 300]]), 0.85)).toBe(seeded)
  })

  it('patches only the targeted goal', () => {
    const list = addGoal([scenario('A')], 'A', null, 0.95, 'raw')
    const next = updateGoal(list, 'A', 'g2', { threshold: 110, required: 3, cm360: 42 })
    expect(next[0].goals[0]).toMatchObject({ id: 'g1', threshold: null })
    expect(next[0].goals[1]).toMatchObject({ id: 'g2', threshold: 110, required: 3, cm360: 42 })
  })

  it('leaves other scenarios untouched', () => {
    const list = [scenario('A'), scenario('B')]
    const next = updateGoal(list, 'A', 'g1', { threshold: 5 })
    expect(next[1]).toBe(list[1])
  })

  it('removes a goal', () => {
    const list = addGoal([scenario('A')], 'A', null, 0.95, 'raw')
    expect(removeGoal(list, 'A', 'g1')[0].goals.map(g => g.id)).toEqual(['g2'])
  })

  it('keeps at least one goal when the last is removed', () => {
    const next = removeGoal([scenario('A')], 'A', 'g1')
    expect(next[0].goals).toHaveLength(1)
    expect(next[0].goals[0]).toMatchObject({ threshold: null, cm360: null, achieved: null })
  })

  it('never drops a receipt through an ordinary edit, however transient', () => {
    // The goal row commits on every keystroke, so backspacing the play count
    // lands `required: 1` before the user retypes `2`. The completion must ride
    // that out.
    const list = [scenario('A', [
      latchedGoal('g1', { threshold: 10, required: 2 }, [banked(10, 100), banked(10, 200)]),
    ])]
    const mid = updateGoal(list, 'A', 'g1', { required: 1 })
    const back = updateGoal(mid, 'A', 'g1', { required: 2 })
    expect(back[0].goals[0].achieved).toEqual(list[0].goals[0].achieved)
    expect(achievementApplies(back[0].goals[0])).toBe(true)
  })
})

describe('parseNumericInput', () => {
  it.each([
    ['', null],
    ['   ', null],
    ['abc', null],
    ['0', null],
    ['-5', null],
    ['850', 850],
    [' 40.5 ', 40.5],
  ])('parses %j as %j', (raw, expected) => {
    expect(parseNumericInput(raw as string)).toBe(expected)
  })
})

describe('parseRequiredInput', () => {
  it('floors and clamps to at least 1', () => {
    expect(parseRequiredInput('3.9')).toBe(3)
    expect(parseRequiredInput('0')).toBe(1)
    expect(parseRequiredInput('-4')).toBe(1)
  })

  it('caps runaway values and falls back when unparseable', () => {
    expect(parseRequiredInput('100000')).toBe(999)
    expect(parseRequiredInput('abc', 5)).toBe(5)
  })

  it('defaults to the standard requirement', () => {
    expect(parseRequiredInput('abc')).toBe(2)
  })

  it('treats blank as mid-edit rather than as one play', () => {
    // Number('') is 0, which is finite and would otherwise clamp up to 1 —
    // committing a requirement the user never typed on a bare backspace.
    expect(parseRequiredInput('', 7)).toBe(7)
    expect(parseRequiredInput('   ', 7)).toBe(7)
  })
})

describe('defaultTargetFor', () => {
  it('takes 95% of the high score by default', () => {
    expect(defaultTargetFor(1000)).toBe(950)
  })

  it('scales by an explicit ratio and rounds to two decimals', () => {
    expect(defaultTargetFor(1000, 0.9)).toBe(900)
    expect(defaultTargetFor(1234.567, 0.95)).toBe(1172.84)
  })

  it('has no target without a high score', () => {
    expect(defaultTargetFor(null)).toBeNull()
  })

  it('has no target for a nonsensical ratio', () => {
    expect(defaultTargetFor(1000, 0)).toBeNull()
    expect(defaultTargetFor(1000, -0.5)).toBeNull()
    expect(defaultTargetFor(1000, NaN)).toBeNull()
  })

  it('applies the decay formula when the mode is decay', () => {
    // (2 - 0.95) * 1000 - 1000 * (1 - 0.95) = 1050 - 50 = 1000
    expect(defaultTargetFor(1000, 0.95, 'decay')).toBe(1000)
  })
})

describe('seedMissingTargets', () => {
  const pbs = (entries: Array<[string, number | null]>) => new Map(entries)

  it('fills an unset target from 95% of the high score', () => {
    const list = [scenario('S')]
    expect(seedMissingTargets(list, pbs([['S', 1000]]))[0].goals[0].threshold).toBe(950)
  })

  it('seeds from the ratio it is given, so a goal with nothing to clone opens at the selected threshold', () => {
    const list = [scenario('S')]
    expect(seedMissingTargets(list, pbs([['S', 1000]]), 0.9)[0].goals[0].threshold).toBe(900)
    expect(seedMissingTargets(list, pbs([['S', 1000]]), 0.85)[0].goals[0].threshold).toBe(850)
  })

  it('seeds a decay-mode scenario with the decay formula', () => {
    const list = [scenario('S')]
    const modes = new Map<string, 'raw' | 'decay'>([['S', 'decay']])
    expect(seedMissingTargets(list, pbs([['S', 1000]]), 0.95, modes)[0].goals[0].threshold).toBe(1000)
  })

  it('leaves a target that is already set alone, however stale', () => {
    const list = [scenario('S', [makeGoal('g1', { threshold: 100 })])]
    const seeded = seedMissingTargets(list, pbs([['S', 1000]]))
    expect(seeded[0].goals[0].threshold).toBe(100)
    expect(seedMissingTargets(seeded, pbs([['S', 1200]]))).toBe(seeded)
  })

  it('seeds only the goals that lack a target', () => {
    const list = [scenario('S', [makeGoal('g1', { threshold: 100 }), makeGoal('g2')])]
    const goals = seedMissingTargets(list, pbs([['S', 200]]))[0].goals
    expect(goals.map(g => g.threshold)).toEqual([100, 190])
  })

  it('waits for a high score before seeding', () => {
    const list = [scenario('S')]
    expect(seedMissingTargets(list, pbs([['S', null]]))).toBe(list)
    expect(seedMissingTargets(list, pbs([]))).toBe(list)
  })

  it('seeds each scenario from its own high score', () => {
    const list = [scenario('A'), scenario('B')]
    const next = seedMissingTargets(list, pbs([['A', 100], ['B', 200]]))
    expect(next.map(t => t.goals[0].threshold)).toEqual([95, 190])
  })

  it('returns the same list when there is nothing to seed', () => {
    const list = [scenario('S', [makeGoal('g1', { threshold: 50, seedRatio: 0.9 })])]
    expect(seedMissingTargets(list, pbs([['S', 1000]]))).toBe(list)
  })

  it('does not mutate the list it is given', () => {
    const list = [scenario('S')]
    seedMissingTargets(list, pbs([['S', 1000]]))
    expect(list[0].goals[0].threshold).toBeNull()
  })

  it('is idempotent, so a later PB never moves a seeded target', () => {
    const once = seedMissingTargets([scenario('S')], pbs([['S', 1000]]))
    const twice = seedMissingTargets(once, pbs([['S', 2000]]))
    expect(twice).toBe(once)
    expect(twice[0].goals[0].threshold).toBe(950)
  })
})

describe('sessionProgressWindow', () => {
  it('uses the first completed run and the latest run, with the global reset as a lower bound', () => {
    const current = session([103, 101], NOW)
    expect(sessionProgressWindow(current, NOW - 120_000)).toEqual({ from: NOW - 60_000, through: NOW })
    expect(sessionProgressWindow(current, NOW - 30_000)).toEqual({ from: NOW - 30_000, through: NOW })
    expect(sessionProgressWindow(null, NOW)).toBeNull()
  })

  it('keeps historical personal bests and excludes runs outside the session from progress', () => {
    const current = session([101, 99], NOW)
    const history = [run(103, NOW - 1_200_000), run(99, NOW - 60_000), run(101, NOW), run(104, NOW + 60_000)]
    const tracked = scenario('S', [makeGoal('g1', { threshold: 100 })])
    const progress = computeTrackedProgress(tracked, history, sessionProgressWindow(current, null))
    expect(progress.playCount).toBe(2)
    expect(progress.goals[0].plays.map(p => [p.score, p.isPB])).toEqual([[101, false]])
  })
})

describe('matchesSens', () => {
  it('accepts any run when the goal has no sensitivity', () => {
    expect(matchesSens(40, null)).toBe(true)
    expect(matchesSens(null, null)).toBe(true)
  })

  it('rejects a run with no recorded sensitivity when the goal has one', () => {
    expect(matchesSens(null, 40)).toBe(false)
  })

  it('accepts within tolerance and rejects outside it', () => {
    expect(matchesSens(40.2, 40)).toBe(true)
    expect(matchesSens(40.25, 40)).toBe(true)
    expect(matchesSens(40.3, 40)).toBe(false)
    expect(matchesSens(42, 40)).toBe(false)
  })
})

describe('matchesGoal', () => {
  it('needs the target cleared at the goal sensitivity', () => {
    const g = makeGoal('g1', { threshold: 100, cm360: 40 })
    expect(matchesGoal(run(100, 1, 40), g)).toBe(true)
    expect(matchesGoal(run(99, 1, 40), g)).toBe(false)
    expect(matchesGoal(run(200, 1, 45), g)).toBe(false)
  })

  it('clears nothing while the target is unknown', () => {
    expect(matchesGoal(run(9999, 1, 40), makeGoal('g1', { threshold: null, cm360: 40 }))).toBe(false)
  })

  it('rejects a play from before the goal restarted its count', () => {
    const g = makeGoal('g1', { threshold: 100, countsFrom: 50 })
    expect(matchesGoal(run(100, 49), g)).toBe(false)
    expect(matchesGoal(run(100, 50), g)).toBe(true)
  })

  it('treats a goal persisted without a count restart as counting everything', () => {
    const legacy = Object.fromEntries(
      Object.entries(makeGoal('g1', { threshold: 100 })).filter(([k]) => k !== 'countsFrom'),
    ) as TrackerGoal
    expect(matchesGoal(run(100, 1), legacy)).toBe(true)
  })
})

describe('rankGoalsByStrictness', () => {
  it('ranks a sensitivity-specific goal above an any-sensitivity one', () => {
    // Even when the any-sensitivity goal asks for a higher score: naming a
    // sensitivity is the stronger claim on a play.
    expect(ids([
      makeGoal('any', { threshold: 200, cm360: null }),
      makeGoal('sens', { threshold: 10, cm360: 52 }),
    ])).toEqual(['sens', 'any'])
  })

  it('ranks the higher target first among goals of the same kind', () => {
    expect(ids([
      makeGoal('low', { threshold: 10, cm360: 52 }),
      makeGoal('high', { threshold: 20, cm360: 52 }),
    ])).toEqual(['high', 'low'])
    expect(ids([
      makeGoal('low', { threshold: 10 }),
      makeGoal('high', { threshold: 20 }),
    ])).toEqual(['high', 'low'])
  })

  it('falls back to list position, not to anything about the goal', () => {
    const a = makeGoal('a', { threshold: 10, cm360: 52 })
    const b = makeGoal('b', { threshold: 10, cm360: 52 })
    expect(ids([a, b])).toEqual(['a', 'b'])
    expect(ids([b, a])).toEqual(['b', 'a'])
  })

  it('ignores how many plays a goal wants', () => {
    // `required` is how much work the goal is, not how hard one play has to be.
    expect(ids([
      makeGoal('few', { threshold: 10, cm360: 52, required: 1 }),
      makeGoal('many', { threshold: 10, cm360: 52, required: 9 }),
    ])).toEqual(['few', 'many'])
  })

  it('ranks a goal with no target behind its peers', () => {
    expect(ids([
      makeGoal('unseeded', { threshold: null, cm360: 52 }),
      makeGoal('seeded', { threshold: 10, cm360: 52 }),
    ])).toEqual(['seeded', 'unseeded'])
  })

  it('handles degenerate lists', () => {
    expect(rankGoalsByStrictness([])).toEqual([])
    expect(rankGoalsByStrictness([makeGoal('g1')])).toEqual([0])
  })
})

describe('assignPlays', () => {
  // The worked example the feature was specified from: a strict goal at a named
  // sensitivity next to a lenient one that takes anything.
  const bucketGoals = [
    makeGoal('strict', { threshold: 10, required: 2, cm360: 52 }),
    makeGoal('loose', { threshold: 9, required: 2, cm360: null }),
  ]
  const bucketPlays = [run(10, 1, 52), run(10, 2, 52), run(10, 3, 52), run(9, 4, 52)]

  it('credits the strictest goal first, then falls through once it is full', () => {
    expect(assignPlays(bucketGoals, bucketPlays)).toEqual([
      { goalIndex: 0, overflow: false }, // strict 1/2
      { goalIndex: 0, overflow: false }, // strict 2/2, full
      { goalIndex: 1, overflow: false }, // strict full, so this counts for loose
      { goalIndex: 1, overflow: false }, // a 9 never cleared strict anyway
    ])
  })

  it('keeps a play on the strictest goal it cleared once every match is full', () => {
    const fifth = [...bucketPlays, run(10, 5, 52)]
    expect(assignPlays(bucketGoals, fifth)[4]).toEqual({ goalIndex: 0, overflow: true })
  })

  it('is append-only: a later play never moves an earlier one', () => {
    // The property that makes greedy assignment safe to recompute every render.
    const plays = [...bucketPlays, run(10, 5, 52)]
    const full = assignPlays(bucketGoals, plays)
    for (let n = 0; n <= plays.length; n++) {
      expect(assignPlays(bucketGoals, plays.slice(0, n))).toEqual(full.slice(0, n))
    }
  })

  it('credits nothing to a goal with no target yet', () => {
    expect(assignPlays([makeGoal('g1', { threshold: null })], [run(9999, 1, 52)])).toEqual([null])
  })

  it('credits nothing for a play at the wrong sensitivity or below every target', () => {
    const goals = [makeGoal('g1', { threshold: 10, cm360: 52 })]
    expect(assignPlays(goals, [run(10, 1, 45)])).toEqual([null])
    expect(assignPlays([makeGoal('g1', { threshold: 10 })], [run(9, 1)])).toEqual([null])
  })

  it('applies the sensitivity tolerance when crediting', () => {
    const goals = [makeGoal('g1', { threshold: 10, required: 5, cm360: 40 })]
    expect(assignPlays(goals, [run(10, 1, 40.25)])[0]).toMatchObject({ goalIndex: 0 })
    expect(assignPlays(goals, [run(10, 1, 40.3)])).toEqual([null])
  })

  it('gives a run with no recorded sensitivity only to an any-sensitivity goal', () => {
    expect(assignPlays([makeGoal('g1', { threshold: 10 })], [run(10, 1, null)])[0])
      .toMatchObject({ goalIndex: 0 })
    expect(assignPlays([makeGoal('g1', { threshold: 10, cm360: 40 })], [run(10, 1, null)]))
      .toEqual([null])
  })

  it('breaks a two-sensitivity overlap on the target, then on list position', () => {
    // Goals within 2 × CM360_TOLERANCE of each other really can both take one
    // run, so the comparator has to settle it.
    const differentTargets = [
      makeGoal('lower', { threshold: 10, required: 1, cm360: 40 }),
      makeGoal('higher', { threshold: 20, required: 1, cm360: 40.4 }),
    ]
    expect(assignPlays(differentTargets, [run(25, 1, 40.2)])[0]).toMatchObject({ goalIndex: 1 })

    const sameTargets = [
      makeGoal('first', { threshold: 10, required: 1, cm360: 40 }),
      makeGoal('second', { threshold: 10, required: 1, cm360: 40.4 }),
    ]
    expect(assignPlays(sameTargets, [run(15, 1, 40.2)])[0]).toMatchObject({ goalIndex: 0 })
  })

  it('overflows every match on a goal that asks for no plays', () => {
    const goals = [makeGoal('g1', { threshold: 10, required: 0 })]
    expect(assignPlays(goals, [run(10, 1)])).toEqual([{ goalIndex: 0, overflow: true }])
  })

  it('has no room on a latched goal, so live plays fall through', () => {
    const goals = [
      latchedGoal('done', { threshold: 10, required: 2, cm360: 52 }, [banked(10, 1, 52), banked(10, 2, 52)]),
      makeGoal('open', { threshold: 9, required: 2, cm360: null }),
    ]
    expect(assignPlays(goals, [run(10, 10, 52)])).toEqual([{ goalIndex: 1, overflow: false }])
  })

  it('is not a maximum matching, and that is the accepted trade', () => {
    // A sensitivity-specific goal with a LOWER target than an any-sensitivity
    // one is the shape greedy handles badly: the 115 could have completed both
    // goals by going to `stretch`, but sensitivity outranks target, so it lands
    // on `baseline` and the 105 — which clears nothing else — is wasted.
    //
    // No fixed priority rule avoids this; swapping the ranking keys fixes this
    // case and breaks its mirror. If this test ever fails, the assignment
    // algorithm changed on purpose.
    const goals = [
      makeGoal('baseline', { threshold: 100, required: 1, cm360: 40 }),
      makeGoal('stretch', { threshold: 110, required: 1, cm360: null }),
    ]
    expect(assignPlays(goals, [run(115, 1, 40), run(105, 2, 40)])).toEqual([
      { goalIndex: 0, overflow: false },
      { goalIndex: 0, overflow: true },
    ])
  })
})

describe('achievementApplies', () => {
  const done = () => latchedGoal(
    'g1',
    { threshold: 100, required: 2, cm360: 40 },
    [banked(100, 1, 40), banked(105, 2, 40)],
  )

  it('stands while the banked plays still satisfy the goal', () => {
    expect(achievementApplies(done())).toBe(true)
  })

  it('does not stand for a goal persisted before receipts existed', () => {
    // Old localStorage entries have no `achieved` key at all, so the runtime
    // value is `undefined` however the field is typed.
    const legacy = JSON.parse(
      '{"id":"g1","threshold":100,"required":2,"cm360":40}',
    ) as TrackerGoal
    expect(achievementApplies(legacy)).toBe(false)
  })

  it('does not stand for a goal with no target', () => {
    expect(achievementApplies({ ...done(), threshold: null })).toBe(false)
  })

  it('reopens when the target is raised past a banked score, and closes again', () => {
    expect(achievementApplies({ ...done(), threshold: 101 })).toBe(false)
    expect(achievementApplies({ ...done(), threshold: 100 })).toBe(true)
  })

  it('reopens when the sensitivity stops matching, and closes again', () => {
    expect(achievementApplies({ ...done(), cm360: 52 })).toBe(false)
    expect(achievementApplies({ ...done(), cm360: null })).toBe(true)
  })

  it('reopens when more plays are demanded than were banked', () => {
    expect(achievementApplies({ ...done(), required: 3 })).toBe(false)
    expect(achievementApplies({ ...done(), required: 1 })).toBe(true)
  })
})

describe('latchAchievedGoals', () => {
  const runs = [run(100, 1100, 40), run(105, 1200, 40), run(110, 1300, 40)]
  const open = () => scenario('S', [makeGoal('g1', { threshold: 100, required: 2, cm360: 40 })])
  const progressFor = (t: TrackedScenario, since: number | null = 1000) =>
    progressMap(progressFrom(t, runs, since))

  it('stamps a completed goal with the given instant and its credited plays', () => {
    const list = [open()]
    const next = latchAchievedGoals(list, progressFor(list[0]), 7777)
    expect(next[0].goals[0].achieved).toEqual({
      at: 7777,
      plays: [
        { score: 100, ts: 1100, cm360: 40, isPB: true },
        { score: 105, ts: 1200, cm360: 40, isPB: true },
      ],
    })
  })

  it('banks only the plays that counted, not the overflow', () => {
    const list = [open()]
    const next = latchAchievedGoals(list, progressFor(list[0]), 1)
    expect(next[0].goals[0].achieved?.plays.map(p => p.score)).toEqual([100, 105])
  })

  it('returns the same list when no goal is complete', () => {
    const list = [scenario('S', [makeGoal('g1', { threshold: 100, required: 9, cm360: 40 })])]
    expect(latchAchievedGoals(list, progressFor(list[0]), 1)).toBe(list)
  })

  it('returns the same list when a scenario has no progress to go on', () => {
    const list = [open()]
    expect(latchAchievedGoals(list, new Map(), 1)).toBe(list)
  })

  it('is idempotent, so a second pass never restamps a standing receipt', () => {
    const list = [open()]
    const once = latchAchievedGoals(list, progressFor(list[0]), 100)
    const twice = latchAchievedGoals(once, progressFor(once[0]), 999)
    expect(twice).toBe(once)
    expect(twice[0].goals[0].achieved?.at).toBe(100)
  })

  it('restamps a goal whose receipt stopped applying but is complete again', () => {
    // Bar raised past the banked play, then re-earned at the new bar.
    const stale = [scenario('S', [
      latchedGoal('g1', { threshold: 105, required: 1, cm360: 40 }, [banked(100, 900, 40)], 1),
    ])]
    const next = latchAchievedGoals(stale, progressFor(stale[0]), 4242)
    expect(next[0].goals[0].achieved).toEqual({
      at: 4242,
      plays: [{ score: 105, ts: 1200, cm360: 40, isPB: true }],
    })
  })

  it('matches goals by id, not by position', () => {
    const easy = makeGoal('g1', { threshold: 100, required: 1, cm360: 40 })
    const hard = makeGoal('g2', { threshold: 500, required: 1, cm360: 40 })
    // The progress was computed from a list in the other order.
    const progress = progressMap(progressFrom(scenario('S', [hard, easy]), runs, 1000))
    const next = latchAchievedGoals([scenario('S', [easy, hard])], progress, 1)
    expect(next[0].goals[0].achieved).not.toBeNull()
    expect(next[0].goals[1].achieved).toBeNull()
  })

  it('will not freeze a completion the goal no longer asks for', () => {
    // The user raised the bar between the render that produced this progress and
    // the effect that latches it.
    const list = [open()]
    const progress = progressFor(list[0])
    const moved = [scenario('S', [makeGoal('g1', { threshold: 999, required: 2, cm360: 40 })])]
    expect(latchAchievedGoals(moved, progress, 1)).toBe(moved)
  })

  it('leaves the goal configuration alone and does not mutate its input', () => {
    const list = [open()]
    const next = latchAchievedGoals(list, progressFor(list[0]), 1)
    expect(next[0].goals[0]).toMatchObject({ threshold: 100, required: 2, cm360: 40 })
    expect(list[0].goals[0].achieved).toBeNull()
  })

  it('survives the round trip through storage', () => {
    const list = [open()]
    const next = latchAchievedGoals(list, progressFor(list[0]), 7777)
    expect(JSON.parse(JSON.stringify(next))).toEqual(next)
  })
})

describe('clearScenarioProgress', () => {
  it('clears one scenario’s completed and partial goals and counts only its later runs', () => {
    const tracked = scenario('S', [
      latchedGoal('g1', { threshold: 100, required: 1, cm360: 40 }, [banked(101, 1100, 40)]),
      makeGoal('g2', { threshold: 90, required: 2 }),
    ])
    const other = scenario('T', tracked.goals)
    const [reset, untouched] = clearScenarioProgress([tracked, other], 'S', 1300)
    expect(untouched).toBe(other)
    expect(reset.goals).toMatchObject([
      { threshold: 100, required: 1, cm360: 40, achieved: null },
      { threshold: 90, required: 2 },
    ])
    const before = [run(101, 1100, 40), run(95, 1200)]
    expect(progressFrom(reset, before, 1000)).toMatchObject({ playCount: 0, personalBest: 101 })
    const after = progressFrom(reset, [...before, run(97, 1400)], 1000)
    expect(after.playCount).toBe(1)
    expect(after.goals.map(goal => goal.qualified)).toEqual([0, 1])
    expect(progressFrom(untouched, before, 1000).goals[0].complete).toBe(true)
  })
})

describe('clearAchievements / clearGoalAchievement', () => {
  const two = () => [scenario('S', [
    latchedGoal('g1', { threshold: 10, required: 1 }, [banked(10, 1)]),
    latchedGoal('g2', { threshold: 20, required: 1 }, [banked(20, 2)]),
  ])]

  it('reopens every goal without touching what they ask for', () => {
    const next = clearAchievements(two())
    expect(next[0].goals.map(g => g.achieved)).toEqual([null, null])
    expect(next[0].goals.map(g => g.threshold)).toEqual([10, 20])
  })

  it('reopens just the named goal', () => {
    const next = clearGoalAchievement(two(), 'S', 'g2', 9000)
    expect(next[0].goals[0].achieved).not.toBeNull()
    expect(next[0].goals[1].achieved).toBeNull()
  })

  it('restarts only the named goal\'s count, at the reopen instant', () => {
    const next = clearGoalAchievement(two(), 'S', 'g2', 9000)
    expect(next[0].goals.map(g => g.countsFrom)).toEqual([null, 9000])
  })

  it('returns the same list when there is nothing to reopen', () => {
    const open = [scenario('S')]
    expect(clearAchievements(open)).toBe(open)
    const list = two()
    expect(clearGoalAchievement(list, 'S', 'nope', 9000)).toBe(list)
    expect(clearGoalAchievement(list, 'Other', 'g1', 9000)).toBe(list)
  })

  it('hands a reopened goal back to live counting', () => {
    const list = clearGoalAchievement(two(), 'S', 'g1', 1050)
    const p = progressFrom(list[0], [run(10, 1100)], 1000)
    expect(p.goals[0].complete).toBe(true)
    expect(p.goals[0].achievedAt).toBeNull()
    expect(p.goals[0].plays.map(x => x.score)).toEqual([10])
  })

  it('clears the plays that completed a reopened goal, even inside the window', () => {
    // Both plays sit inside the counting window; before the count restarted,
    // reopening dropped the receipt only for these same plays to re-complete it.
    const plays = [run(10, 1100), run(10, 1200)]
    const list = [scenario('S', [
      latchedGoal('g1', { threshold: 10, required: 2 }, [banked(10, 1100), banked(10, 1200)], 1200),
    ])]
    const reopened = clearGoalAchievement(list, 'S', 'g1', 1300)
    const p = progressFrom(reopened[0], plays, 1000)
    expect(p.goals[0].complete).toBe(false)
    expect(p.goals[0].qualified).toBe(0)
    expect(p.goals[0].plays).toEqual([])
    // Nothing for the latch to re-freeze, so the reopen sticks.
    expect(latchAchievedGoals(reopened, progressMap(p), 1400)).toBe(reopened)

    const after = progressFrom(reopened[0], [...plays, run(11, 1500)], 1000)
    expect(after.goals[0].plays.map(x => x.score)).toEqual([11])
    expect(after.playCount).toBe(3)
  })

  it('lets a play from before the reopen still count toward a looser goal', () => {
    const list = [scenario('S', [
      latchedGoal('strict', { threshold: 20, required: 1 }, [banked(20, 1100)], 1100),
      makeGoal('loose', { threshold: 10, required: 2 }),
    ])]
    const reopened = clearGoalAchievement(list, 'S', 'strict', 1300)
    const p = progressFrom(reopened[0], [run(20, 1100), run(25, 1400)], 1000)
    expect(p.goals[0].plays.map(x => x.score)).toEqual([25])
    expect(p.goals[1].plays.map(x => x.score)).toEqual([20])
  })
})

describe('restartCompletedGoals', () => {
  it('reopens every completed goal and clears the plays that completed it', () => {
    const plays = [run(10, 1100), run(20, 1200), run(10, 1300)]
    const list = [scenario('S', [
      latchedGoal('g1', { threshold: 10, required: 1 }, [banked(10, 1100)], 1100),
      latchedGoal('g2', { threshold: 20, required: 1 }, [banked(20, 1200)], 1200),
    ])]
    const next = restartCompletedGoals(list, 1250, { from: 1000, through: 1300 })
    expect(next[0].goals.map(g => g.achieved)).toEqual([null, null])
    expect(next[0].goals.map(g => g.countsFrom)).toEqual([1250, 1250])

    const p = progressFrom(next[0], plays, 1000)
    // Only the play after the reset counts; the earlier ones stay cleared.
    expect(p.goals.map(g => g.plays.map(x => x.ts))).toEqual([[1300], []])
    expect(p.playCount).toBe(3)
  })

  it('leaves alone a goal whose receipt no longer applies, and its live progress', () => {
    const stale = latchedGoal('g1', { threshold: 50, required: 1 }, [banked(10, 1100)])
    const list = [scenario('S', [stale]), scenario('T')]
    expect(restartCompletedGoals(list, 9000, { from: 0, through: 9000 })).toBe(list)
  })

  it('keeps untouched scenarios by reference', () => {
    const list = [
      scenario('S', [latchedGoal('g1', { threshold: 10, required: 1 }, [banked(10, 1)])]),
      scenario('T'),
    ]
    const next = restartCompletedGoals(list, 9000, { from: 0, through: 9000 })
    expect(next[1]).toBe(list[1])
  })
})

describe('computeTrackedProgress', () => {
  const SESSION_START = 1000
  // Three runs before the session, five during it across two sensitivities.
  const history = [
    run(80, 100, 40),
    run(95, 200, 40),
    run(90, 300, 42),
    run(100, 1100, 40), // session: meets a 100 target at 40
    run(105, 1200, 40), // session: PB, meets target at 40
    run(99, 1300, 40), // session: misses a 100 target
    run(110, 1400, 42), // session: PB, meets a 110 target at 42
    run(112, 1500, 42), // session: PB, meets target at 42
  ]

  const twoGoals = scenario('S', [
    makeGoal('g1', { threshold: 100, required: 2, cm360: 40 }),
    makeGoal('g2', { threshold: 110, required: 3, cm360: 42 }),
  ])

  it('credits each goal only the plays at its own sensitivity', () => {
    const p = progressFrom(twoGoals, history, SESSION_START)
    expect(p.goals[0].plays.map(x => x.score)).toEqual([100, 105])
    expect(p.goals[1].plays.map(x => x.score)).toEqual([110, 112])
    // The 99 cleared no target, so it is credited nowhere — but it was still played.
    expect(p.playCount).toBe(5)
  })

  it('counts qualifying plays per goal', () => {
    const p = progressFrom(twoGoals, history, SESSION_START)
    expect(p.goals[0].qualified).toBe(2)
    expect(p.goals[1].qualified).toBe(2)
  })

  it('completes a goal only once its own requirement is met', () => {
    const p = progressFrom(twoGoals, history, SESSION_START)
    expect(p.goals[0].complete).toBe(true) // 2 of 2
    expect(p.goals[1].complete).toBe(false) // 2 of 3
    expect(p.complete).toBe(false)
  })

  it('is complete only when every goal is', () => {
    const easier = scenario('S', [
      makeGoal('g1', { threshold: 100, required: 2, cm360: 40 }),
      makeGoal('g2', { threshold: 110, required: 2, cm360: 42 }),
    ])
    expect(progressFrom(easier, history, SESSION_START).complete).toBe(true)
  })

  it('judges PBs scenario-wide, across sensitivities', () => {
    const p = progressFrom(twoGoals, history, SESSION_START)
    // At 40: 100 beats the all-time 95 and 105 beats 100.
    expect(p.goals[0].plays.map(x => x.isPB)).toEqual([true, true])
    // At 42: both beat the running best set at 40, so both are PBs.
    expect(p.goals[1].plays.map(x => x.isPB)).toEqual([true, true])
  })

  it('counts plays that both met the target and set a PB', () => {
    const p = progressFrom(twoGoals, history, SESSION_START)
    expect(p.goals[0].pbCount).toBe(2)
    expect(p.goals[1].pbCount).toBe(2)
  })

  it('credits a session PB nowhere when it clears no target, but still counts it', () => {
    const one = scenario('S', [makeGoal('g1', { threshold: 200, required: 1, cm360: 40 })])
    const p = progressFrom(one, history, SESSION_START)
    expect(p.goals[0].plays).toEqual([])
    expect(p.goals[0].qualified).toBe(0)
    expect(p.goals[0].pbCount).toBe(0)
    // Four of the five session runs were personal bests all the same.
    expect(p.pbCount).toBe(4)
  })

  it('gives an any-sensitivity goal its fill and marks the rest overflow', () => {
    const any = scenario('S', [makeGoal('g1', { threshold: 100, required: 1, cm360: null })])
    const p = progressFrom(any, history, SESSION_START)
    // Four session plays clear 100; one fills the requirement, three spill over.
    expect(p.goals[0].plays).toHaveLength(4)
    expect(p.goals[0].qualified).toBe(1)
    expect(p.goals[0].overflowCount).toBe(3)
  })

  it('never reports more qualifying plays than the goal asked for', () => {
    const any = scenario('S', [makeGoal('g1', { threshold: 100, required: 1, cm360: null })])
    const p = progressFrom(any, history, SESSION_START)
    expect(p.goals[0].qualified).toBeLessThanOrEqual(p.goals[0].goal.required)
  })

  it('credits one play to one goal, never to both', () => {
    const overlapping = scenario('S', [
      makeGoal('g1', { threshold: 100, required: 9, cm360: 40 }),
      makeGoal('g2', { threshold: 100, required: 9, cm360: null }),
    ])
    const p = progressFrom(overlapping, history, SESSION_START)
    const credited = p.goals.reduce((n, g) => n + g.plays.length, 0)
    expect(credited).toBeLessThanOrEqual(p.playCount)
    // The 100 and 105 at 40 go to the sensitivity-specific goal; the 110 and 112
    // at 42 clear only the any-sensitivity one.
    expect(p.goals[0].plays.map(x => x.score)).toEqual([100, 105])
    expect(p.goals[1].plays.map(x => x.score)).toEqual([110, 112])
  })

  it('never re-credits a latched goal\'s banked play to a looser goal in the same window', () => {
    // A strict goal is already done, its qualifying run banked. That same run
    // still sits inside the counting window and also clears a looser goal with
    // room to spare — but the physical play must count once, not twice.
    const withLatched = scenario('S', [
      latchedGoal('g1', { threshold: 100, required: 1, cm360: 40 }, [banked(105, 1200, 40, true)]),
      makeGoal('g2', { threshold: 100, required: 5, cm360: null }),
    ])
    const p = progressFrom(withLatched, history, SESSION_START)
    // The banked 105 shows on its own latched goal, and nowhere else.
    expect(p.goals[0].plays.map(x => x.score)).toEqual([105])
    expect(p.goals[1].plays.map(x => x.score)).not.toContain(105)
    const creditedScores = p.goals.flatMap(g => g.plays.map(x => `${x.ts}|${x.score}`))
    expect(creditedScores.length).toBe(new Set(creditedScores).size)
  })

  it('only ever credits a play that genuinely clears the goal', () => {
    const p = progressFrom(twoGoals, history, SESSION_START)
    for (const g of p.goals) {
      expect(g.plays.every(x => x.score >= (g.threshold ?? Infinity))).toBe(true)
      expect(g.plays.every(x => matchesSens(x.cm360, g.goal.cm360))).toBe(true)
    }
  })

  it('reports the target as stored, never rederived from the PB', () => {
    const stale = scenario('S', [makeGoal('g1', { threshold: 85.5, required: 1, cm360: 40 })])
    const p = progressFrom(stale, history, SESSION_START)
    expect(p.personalBest).toBe(112) // the PB has moved well past the target
    expect(p.goals[0].threshold).toBe(85.5)
  })

  it('counts no progress when there is nothing to count from', () => {
    const p = progressFrom(twoGoals, history, null)
    expect(p.goals.every(g => g.plays.length === 0 && g.qualified === 0)).toBe(true)
    expect(p.complete).toBe(false)
    expect(p.personalBest).toBe(112) // the PB still reflects the whole history
  })

  it('counts every play in the window, at any sensitivity', () => {
    // Five runs sit inside the session across 40 and 42 cm/360. The goals share
    // them out one apiece and the 99 goes to neither, but the scenario play
    // count sees all five.
    const p = progressFrom(twoGoals, history, SESSION_START)
    expect(p.playCount).toBe(5)
    expect(p.goals[0].plays).toHaveLength(2)
    expect(p.goals[1].plays).toHaveLength(2)
  })

  it('counts plays that miss every target', () => {
    const unreachable = scenario('S', [makeGoal('g1', { threshold: 9999, cm360: 40 })])
    const p = progressFrom(unreachable, history, SESSION_START)
    expect(p.playCount).toBe(5)
    expect(p.goals[0].qualified).toBe(0)
  })

  it('resets the play count to 0 when the window starts after every run', () => {
    // What "Clear progress" does: the cutoff moves past the whole history.
    expect(progressFrom(twoGoals, history, 9999).playCount).toBe(0)
  })

  it('drops the play count to the plays after a cleared cutoff', () => {
    // Cutoff at 1250 leaves the runs at ts 1300, 1400 and 1500.
    expect(progressFrom(twoGoals, history, 1250).playCount).toBe(3)
  })

  it('has no play count without an active session', () => {
    expect(progressFrom(twoGoals, history, null).playCount).toBe(0)
  })

  it('counts only plays at or after a cleared cutoff inside the session', () => {
    const one = scenario('S', [makeGoal('g1', { threshold: 100, required: 1, cm360: 40 })])
    // Cutoff between the 100 at ts 1100 and the 105 at ts 1200.
    const p = progressFrom(one, history, 1150)
    expect(p.goals[0].plays.map(x => x.score)).toEqual([105])
    expect(p.goals[0].qualified).toBe(1)
  })

  it('still judges PBs against runs that fall before the cutoff', () => {
    const one = scenario('S', [makeGoal('g1', { threshold: 95, required: 1, cm360: 40 })])
    const p = progressFrom(one, history, 1250)
    // The 99 at ts 1300 follows a 105, so it is no PB even though the 105 sits
    // outside the counting window.
    expect(p.goals[0].plays.map(x => [x.score, x.isPB])).toEqual([[99, false]])
  })

  it('handles a scenario with no recorded runs', () => {
    const p = progressFrom(scenario('S'), [], SESSION_START)
    expect(p).toMatchObject({ personalBest: null, complete: false })
    expect(p.goals[0]).toMatchObject({ threshold: null, plays: [], qualified: 0, pbCount: 0 })
  })

  it('credits nothing while the target is unknown', () => {
    const p = progressFrom(scenario('S'), [run(500, 1100, 40)], SESSION_START)
    expect(p.goals[0].threshold).toBeNull()
    expect(p.goals[0].qualified).toBe(0)
    expect(p.goals[0].plays).toEqual([])
    expect(p.playCount).toBe(1)
  })

  it('counts a run exactly on the target', () => {
    const exact = scenario('S', [makeGoal('g1', { threshold: 100, required: 1, cm360: 40 })])
    const p = progressFrom(exact, history, SESSION_START)
    expect(p.goals[0].plays[0].score).toBe(100)
    expect(p.goals[0].qualified).toBe(1)
  })

  it('orders unsorted input and ignores malformed runs', () => {
    const messy = [run(105, 1200, 40), run(NaN, 1150, 40), run(100, 1100, 40)]
    const one = scenario('S', [makeGoal('g1', { threshold: 100, required: 1, cm360: 40 })])
    const p = progressFrom(one, messy, SESSION_START)
    expect(p.goals[0].plays.map(x => x.score)).toEqual([100, 105])
  })

  it('does not mutate the runs it is given', () => {
    const runs = [run(2, 1200, 40), run(1, 1100, 40)]
    progressFrom(scenario('S'), runs, SESSION_START)
    expect(runs.map(r => r.score)).toEqual([2, 1])
  })

  it('is not complete when a scenario somehow has no goals', () => {
    expect(progressFrom({ name: 'S', goals: [] }, history, SESSION_START).complete)
      .toBe(false)
  })
})

describe('computeTrackedProgress with a latched goal', () => {
  const done = () => scenario('S', [
    latchedGoal(
      'g1',
      { threshold: 100, required: 2, cm360: 40 },
      [banked(100, 1100, 40, true), banked(105, 1200, 40, true)],
      6000,
    ),
  ])
  const sessionRuns = [run(100, 1100, 40), run(105, 1200, 40)]

  it('drops a saved completion and its scores once the counting window moves past them', () => {
    const p = progressFrom(done(), sessionRuns, 99999)
    expect(p.goals[0]).toMatchObject({
      complete: false, qualified: 0, achievedAt: null, plays: [],
    })
    expect(p.playCount).toBe(0)
    expect(p.personalBest).toBe(105)
  })

  it('shows zero progress without an active session, including after a restart', () => {
    const saved = JSON.parse(JSON.stringify(done()))
    expect(progressFrom(saved, sessionRuns, null).goals[0]).toMatchObject({ complete: false, plays: [] })
  })

  it('replaces a saved receipt when a new session earns the same goal', () => {
    const saved = JSON.parse(JSON.stringify(done()))
    const live = progressFrom(saved, [...sessionRuns, run(110, 10000, 40), run(115, 10100, 40)], 10000)
    const [next] = latchAchievedGoals([saved], progressMap(live), 10100)
    expect(next.goals[0].achieved?.plays.map(play => play.score)).toEqual([110, 115])
  })

  it('does not double-count the plays it was latched from', () => {
    // In the session it completed, its qualifying runs are both banked and still
    // inside the window.
    const p = progressFrom(done(), sessionRuns, 1000)
    expect(p.goals[0].plays).toHaveLength(2)
    expect(p.goals[0].plays.every(x => !x.overflow)).toBe(true)
  })

  it('sends live plays past it to a looser goal, then back as overflow', () => {
    const list = scenario('S', [
      latchedGoal(
        'g1',
        { threshold: 10, required: 2, cm360: 52 },
        [banked(10, 1000, 52), banked(10, 1050, 52)],
      ),
      makeGoal('g2', { threshold: 9, required: 2, cm360: null }),
    ])
    const p = progressFrom(
      list,
      [run(10, 1100, 52), run(10, 1200, 52), run(10, 1300, 52)],
      1000,
    )
    // The loose goal takes the first two, because the latched one has no room.
    expect(p.goals[1].plays.map(x => x.ts)).toEqual([1100, 1200])
    expect(p.goals[1].complete).toBe(true)
    // With both full, the third stays on the strictest goal it cleared.
    expect(p.goals[0].plays.map(x => [x.ts, x.overflow]))
      .toEqual([[1000, false], [1050, false], [1300, true]])
    expect(p.goals[0].qualified).toBe(2)
    expect(p.goals[0].overflowCount).toBe(1)
  })

  it('reopens and hands its capacity back when the target is raised', () => {
    const raised = scenario('S', [{ ...done().goals[0], threshold: 200 }])
    const p = progressFrom(raised, [...sessionRuns, run(200, 1300, 40)], 1000)
    expect(p.goals[0].achievedAt).toBeNull()
    // The banked 100 and 105 are not rendered; only the live 200 counts.
    expect(p.goals[0].plays.map(x => x.score)).toEqual([200])
    expect(p.goals[0].qualified).toBe(1)
    expect(p.goals[0].complete).toBe(false) // 1 of 2
  })

  it('marks banked plays beyond a lowered requirement as overflow', () => {
    const lowered = scenario('S', [{ ...done().goals[0], required: 1 }])
    const p = progressFrom(lowered, [], 1000)
    expect(p.goals[0].qualified).toBe(1)
    expect(p.goals[0].overflowCount).toBe(1)
    expect(p.goals[0].plays.map(x => [x.score, x.overflow]))
      .toEqual([[100, false], [105, true]])
  })

  it('reports the scenario complete when every goal is latched', () => {
    const p = progressFrom(done(), [], 1000)
    expect(p.complete).toBe(true)
    expect(p.playCount).toBe(0)
  })
})

it('credits extra 20 cm/360 plays to Any while reserving both specific goals', () => {
  const goals = [null, 20, 30].map(cm360 => makeGoal(String(cm360), { cm360, required: 2, threshold: 95 }))
  const plays = [20, 20, 20, 20, 30, 30].map((sens, i) => run(96, i, sens))
  const progress = computeTrackedProgress(scenario('Pasu', goals), plays, { from: 0, through: 6 })
  expect(progress.complete).toBe(true)
  expect(progress.goals.map(goal => goal.qualified)).toEqual([2, 2, 2])
  expect(computeTrackedProgress(scenario('Pasu', goals), plays.slice(0, 5), { from: 0, through: 6 }).complete).toBe(false)
})

describe('recalibrateGoals', () => {
  const modes = new Map<string, 'raw' | 'decay'>([['A', 'raw'], ['B', 'decay']])

  it('keeps individual percentages and scales typed gauntlet targets by completion time', () => {
    const list = ['A', 'B'].map(name => scenario(name, [
      makeGoal('g1', { seedRatio: 0.95 }),
      makeGoal('g2', { threshold: 890, required: 3, cm360: 30 }),
    ]))
    const seeded = seedMissingTargets(list, new Map([['A', 1000], ['B', 900]]), 0.8, modes)
    const latest = new Map([['A', 1200], ['B', 920]])
    expect(seedMissingTargets(seeded, latest, 0.85, modes)).toBe(seeded)
    const result = recalibrateGoals(seeded, latest, modes)
    expect(result.map(s => s.goals.map(g => g.threshold))).toEqual([[1140, 1068], [916, 912]])
    expect(result[1].goals[1]).toMatchObject({ cm360: 30, required: 3 })
    expect(recalibrateGoals(result, latest, modes)).toBe(result)
    expect(seeded[1].goals[1].threshold).toBe(890)
  })

  it('retains full precision across recalibrations and replaces the baseline after manual edits', () => {
    const list = [scenario('A', [makeGoal('g1', { threshold: 2 })])]
    const seeded = seedMissingTargets(list, new Map([['A', 3]]))
    const first = recalibrateGoals(seeded, new Map([['A', 4]]), modes)
    expect(first[0].goals[0].threshold).toBe(2.67)
    const latest = new Map([['A', 6]])
    expect(recalibrateGoals(first, latest, modes)[0].goals[0].threshold).toBe(4)
    const edited = updateGoal(first, 'A', 'g1', { threshold: 5 })
    const reset = seedMissingTargets(edited, new Map([['A', 4]]))
    expect(recalibrateGoals(reset, latest, modes)[0].goals[0].threshold).toBe(7.5)
  })

  it('skips unavailable PBs and undefined ratios', () => {
    const list = ['A', 'B'].map(name => scenario(name, [makeGoal('g1', { threshold: 980 })]))
    const seeded = seedMissingTargets(list, new Map([['A', 1200], ['B', 1000]]))
    expect(recalibrateGoals(seeded, new Map([['B', 990]]), modes)).toBe(seeded)
  })
})
