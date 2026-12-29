import { toRun } from '../../lib/trainer/scoring'
import { useEffect, useMemo, useState } from 'react'
import { EventsOn } from '../../../wailsjs/runtime'
import { useStore } from '../../hooks/useStore'
import { getScenarioHistory } from '../../lib/internal'
import type { ScenarioRun } from '../../lib/trainer/tracker'
import { getScenarioName, normalizeScenarioKey } from '../../lib/utils'
import type { ScenarioRecord } from '../../types/ipc'

/**
 * Full run history for each tracked scenario, merged with the in-memory store so
 * a play that just landed shows up before the history refetch completes.
 */
export function useTrackedRuns(names: string[]): Map<string, ScenarioRun[]> {
  const storeScenarios = useStore(s => s.scenarios)
  const [histories, setHistories] = useState<Map<string, ScenarioRecord[]>>(new Map())
  // Collapse the name list to a string so the effect re-runs on content rather
  // than array identity. Newline is safe: scenario names are single-line.
  const key = names.join('\n')

  useEffect(() => {
    const wanted = key ? key.split('\n') : []
    if (wanted.length === 0) {
      setHistories(new Map())
      return
    }
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    let generation = 0

    const load = () => {
      const request = ++generation
      Promise.all(wanted.map(n => getScenarioHistory(n).catch(() => null)))
        .then(results => {
          if (cancelled || request !== generation) return
          // A failed fetch must never seed a goal from bounded recent runs.
          const loaded = new Map<string, ScenarioRecord[]>()
          results.forEach((records, i) => { if (records) loaded.set(wanted[i], records) })
          setHistories(loaded)
        })
        .catch(() => { /* ignore */ })
    }
    const keys = new Set(wanted.map(normalizeScenarioKey))
    const trigger = (record?: ScenarioRecord) => {
      if (record?.stats && !keys.has(normalizeScenarioKey(getScenarioName(record)))) return
      if (timer) clearTimeout(timer)
      timer = setTimeout(load, 400)
    }

    load()
    const offStart = EventsOn('watcher:started', () => {
      generation++
      setHistories(new Map())
      trigger()
    })
    const offAdd = EventsOn('scenario:added', trigger)
    const offUpd = EventsOn('scenario:updated', trigger)
    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
      try { offStart() } catch { /* ignore */ }
      try { offAdd() } catch { /* ignore */ }
      try { offUpd() } catch { /* ignore */ }
    }
  }, [key])

  return useMemo(() => {
    const wanted = key ? key.split('\n') : []
    const byKey = new Map<string, string>(wanted.map(n => [normalizeScenarioKey(n), n]))

    // Start from fetched history, then fold in store records for the same
    // scenario. Deduping on timestamp+score keeps the overlap from double-counting.
    const acc = new Map<string, Map<string, ScenarioRun>>(wanted.filter(n => histories.has(n)).map(n => [n, new Map()]))
    const put = (name: string, rec: ScenarioRecord) => {
      const bucket = acc.get(name)
      if (!bucket) return
      const run = toRun(rec)
      if (run) bucket.set(`${run.ts}|${run.score}`, run)
    }

    for (const [name, records] of histories) {
      for (const rec of records) put(name, rec)
    }
    // Only fold the store in once a scenario's full history has loaded. Before
    // that, the store holds a bounded window of recent plays and none of the
    // older ones — so treating it as the whole history hands PB detection a
    // false all-time best and lights a mere session best up as a personal best.
    // An empty block for the split second before history lands is the honest
    // state, and once loaded the store still layers a just-landed play on top.
    for (const rec of storeScenarios) {
      const name = byKey.get(normalizeScenarioKey(getScenarioName(rec)))
      if (name && histories.has(name)) put(name, rec)
    }

    return new Map(Array.from(acc, ([name, bucket]) => [name, Array.from(bucket.values())]))
  }, [histories, storeScenarios, key])
}
