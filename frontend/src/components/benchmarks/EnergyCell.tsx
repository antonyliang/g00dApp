import type { GroupEnergy } from '../../lib/benchmarks/rankInput'
import { rankAt } from '../../lib/benchmarks/rankInput'
import { rankTextColor } from '../../lib/benchmarks/ui'
import { MISSING_STR } from '../../lib/constants'
import { formatNumber } from '../../lib/utils'
import type { RankDef } from '../../types/ipc'

type EnergyCellProps = {
  group: GroupEnergy | undefined
  /** The energy each rank starts at. */
  levels: number[]
  ranks: RankDef[]
  scenarioIndex: number
  scenarioCount: number
}

/**
 * A scenario's energy where the formula scores each one. Otherwise the group's,
 * in one cell spanning its scenarios, which only the first of them emits.
 */
export function EnergyCell({ group, levels, ranks, scenarioIndex, scenarioCount }: EnergyCellProps) {
  const perScenario = group?.scenarios
  if (!perScenario && scenarioIndex > 0) return null

  const energy = perScenario ? perScenario[scenarioIndex] : group?.total
  const color = energy == null ? undefined : ranks[Math.min(ranks.length, rankAt(energy, levels)) - 1]?.color
  return (
    <div
      className="text-[12px] text-primary flex items-center justify-center"
      style={{ gridRow: perScenario ? undefined : `span ${scenarioCount}`, color: rankTextColor(color) }}
    >
      {energy == null ? MISSING_STR : formatNumber(Math.floor(energy))}
    </div>
  )
}
