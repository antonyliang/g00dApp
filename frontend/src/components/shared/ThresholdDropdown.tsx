import { Dropdown } from './Dropdown'

const OPTIONS = [
  { label: '95%', value: '0.95' },
  { label: '90%', value: '0.9' },
  { label: '85%', value: '0.85' },
]

/** Picks the share of a personal best that new targets aim for. */
export function ThresholdDropdown({ value, onChange }: { value: number; onChange: (ratio: number) => void }) {
  return <Dropdown size="sm" label="Threshold" value={String(value)} onChange={v => onChange(Number(v))} options={OPTIONS} />
}
