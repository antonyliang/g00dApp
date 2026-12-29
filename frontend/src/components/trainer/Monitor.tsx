import { useEffect, useState } from 'react'
import { Pin, Maximize2, Play } from 'lucide-react'
import { WindowGetSize, WindowSetSize, WindowSetAlwaysOnTop, WindowGetPosition, WindowSetPosition,
  WindowIsMaximised, WindowMaximise, WindowUnmaximise } from '../../../wailsjs/runtime'
import { LaunchScenario } from '../../../wailsjs/go/main/App'
import { formatNumber } from '../../lib/utils'
import type { ScenarioRun, TrackedProgress } from '../../lib/trainer/tracker'
import { Button } from '../shared/Button'

export function Monitor({ items, latest, onClose }: {
  items: TrackedProgress[]
  latest: ReadonlyMap<string, ScenarioRun>
  onClose: () => void
}) {
  const [pinned, setPinned] = useState(true)
  const [failure, setFailure] = useState('')
  useEffect(() => {
    let closed = false
    let restore: (() => void) | undefined
    async function compact() {
      const maximised = await WindowIsMaximised()
      if (closed) return
      if (maximised) WindowUnmaximise()
      restore = () => { if (maximised) WindowMaximise() }
      const [size, position] = await Promise.all([WindowGetSize(), WindowGetPosition()])
      if (closed) return
      restore = () => {
        WindowSetSize(size.w, size.h)
        WindowSetPosition(position.x, position.y)
        if (maximised) WindowMaximise()
      }
      WindowSetSize(400, 580)
    }
    compact().catch(() => { if (!closed) setFailure('Resize the window manually to use compact mode.') })
    return () => { closed = true; restore?.() }
  }, [])
  useEffect(() => {
    WindowSetAlwaysOnTop(pinned)
    return () => WindowSetAlwaysOnTop(false)
  }, [pinned])

  const current = [...items].sort((a, b) => (latest.get(b.name)?.ts ?? 0) - (latest.get(a.name)?.ts ?? 0))[0]
  const last = current && latest.get(current.name)
  return <div className="fixed inset-0 z-50 bg-surface p-4 text-sm overflow-y-auto tabular-nums space-y-4">
    <div className="flex items-center gap-2">
      <strong className="flex-1">Monitor</strong>
      <Button aria-pressed={pinned} onClick={() => setPinned(!pinned)}><Pin size={14} className="mr-1" />{pinned ? 'Pinned' : 'Pin'}</Button>
      <Button onClick={onClose}><Maximize2 size={14} className="mr-1" />Return</Button>
    </div>
    {failure && <p role="alert">{failure}</p>}
    {current && <section className="space-y-3">
      <h2 className="text-lg font-semibold">{current.name}</h2>
      {last ? <>
        <div className="text-4xl font-bold">{formatNumber(last.score)}</div>
        <p className="text-secondary">Last run · {last.cm360 == null ? 'Unknown sensitivity' : formatNumber(last.cm360) + ' cm/360'} · {current.playCount} attempts</p>
      </> : <p>Waiting for a run from your menu</p>}
      {current.goals.map(({ goal, qualified, complete }) => <div key={goal.id} className="flex gap-3 items-center">
        <span className="flex-1">{goal.cm360 == null ? 'Any' : goal.cm360 + ' cm/360'}</span>
        <span className="text-secondary">{goal.threshold == null ? 'Awaiting PB' : '≥ ' + formatNumber(goal.threshold)}</span>
        <strong className={complete ? 'text-accent' : ''}>{qualified}/{goal.required}</strong>
      </div>)}
    </section>}
    <section className="border-t border-primary pt-3 space-y-2">
      <p className="text-secondary">Menu · {items.filter(item => item.complete).length}/{items.length} complete</p>
      {items.map(item => <button key={item.name} aria-label={'Play ' + item.name}
        className="flex items-center gap-2 w-full p-2 bg-surface-2 rounded hover:bg-surface-3"
        onClick={async () => {
          setFailure('')
          try { await LaunchScenario(item.name) } catch (error) { setFailure(String(error)) }
        }}>
        <Play size={14} /><span className="truncate flex-1 text-left">{item.name}</span>
        {item.complete ? '✓' : item.goals.filter(g => g.complete).length + '/' + item.goals.length}
      </button>)}
    </section>
  </div>
}
