import { useState } from 'react'
import { X } from 'lucide-react'
import { Button } from '../../components/shared/Button'
import { Modal } from '../../components/shared/Modal'
import { trainingMenu, trainingMenuOptions, type TrainingFocus, type TrainingInsight } from '../../lib/analysis/trainingInsights'
import { normalizeScenarioKey } from '../../lib/utils'
import { categories, field } from './categories'

type Props = {
  insights: TrainingInsight[]
  unavailable: ReadonlySet<string>
  today: ReadonlySet<string>
  onClose: () => void
  onAdd: (names: string[]) => void
  destination: string
}

export function MenuBuilder({ insights, unavailable, today, onClose, onAdd, destination }: Props) {
  const [count, setCount] = useState('6')
  const [focus, setFocus] = useState<TrainingFocus>('balanced')
  const [unique, setUnique] = useState(true)
  const [excludeToday, setExcludeToday] = useState(true)
  const [preview, setPreview] = useState<TrainingInsight[] | null>(null)
  const eligible = insights.filter(({ name }) => {
    const key = normalizeScenarioKey(name)
    return !unavailable.has(key) && !(excludeToday && today.has(key))
  })
  const options = trainingMenuOptions(eligible, focus)
  const limit = Number(count)
  const valid = Number.isInteger(limit) && limit > 0 && limit <= 50
  const outdated = preview?.some(item => !options.some(option => option.id === item.id && option.name === item.name))
  return <Modal isOpen title="Build recommended menu" onClose={onClose} width={700} height="auto">
    <div className="space-y-4 overflow-y-auto p-5 text-sm">
      <div className="flex flex-wrap gap-4">
        <label className="flex flex-1 flex-col gap-1">Training focus
          <select className={field} value={focus} onChange={e => { setFocus(e.target.value as TrainingFocus); setPreview(null) }}>
            <option value="balanced">Balanced</option>
            <option value="weaknesses">Address weaknesses</option>
            <option value="recalibrate">Recalibrate neglected skills</option>
            <option value="momentum">Reinforce improvements</option>
          </select>
        </label>
        <label className="flex flex-col gap-1">Number of scenarios
          <input type="number" min={1} max={50} value={count} className={field}
            onChange={e => { setCount(e.target.value); setPreview(null) }} />
        </label>
      </div>
      <div className="flex flex-wrap gap-4">
        <label><input type="checkbox" checked={unique} onChange={e => { setUnique(e.target.checked); setPreview(null) }} /> One scenario per family</label>
        <label><input type="checkbox" checked={excludeToday} onChange={e => { setExcludeToday(e.target.checked); setPreview(null) }} /> Exclude scenarios trained today</label>
      </div>
      <p className="text-secondary">Adding to <strong className="text-primary">{destination}</strong>. Scenarios already in this menu are skipped.</p>
      <Button disabled={!valid} onClick={() => setPreview(trainingMenu(eligible, focus, limit, unique))}>Preview menu</Button>
      {preview && <>
        {preview.length < limit && <p role="status">Showing {preview.length} of {limit} requested. {focus === 'balanced'
          ? 'Balanced limits recalibration. Choose Recalibrate neglected skills for more revisits.'
          : 'Try a broader focus or fewer filters for more suggestions.'}</p>}
        {preview.map((item, index) => <div key={item.id} className="flex items-center gap-3 border-t border-primary pt-3">
          <span className="w-40 text-xs font-semibold text-secondary">{categories[item.category].label}</span>
          <select aria-label={'Scenario ' + (index + 1)} className={field + ' flex-1'} value={item.id}
            onChange={e => {
              const replacement = options.find(option => option.id === e.target.value)
              if (replacement) setPreview(preview.map(row => row === item ? replacement : row))
            }}>
            {options.filter(option => !preview.some(other => other !== item && (other.name === option.name ||
              (unique && other.family === option.family)))).map(option =>
              <option key={option.id} value={option.id}>{option.name}</option>)}
          </select>
          <Button variant="ghost" aria-label={'Remove ' + item.name} onClick={() => setPreview(preview.filter(row => row !== item))}><X size={16} /></Button>
        </div>)}
        {outdated && <p role="alert">Your training history changed. Preview the menu again before adding.</p>}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="accent" disabled={!preview.length || outdated} onClick={() => onAdd(preview.map(item => item.name))}>
            Add {preview.length} to menu
          </Button>
        </div>
      </>}
    </div>
  </Modal>
}
