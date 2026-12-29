import { SegmentedControl } from './SegmentedControl'

type ToggleProps = {
  checked: boolean
  onChange: (v: boolean) => void
  label?: string
  size?: 'sm' | 'md'
  className?: string
  disabled?: boolean
  title?: string
}

export function Toggle({
  checked,
  onChange,
  label,
  size = 'sm',
  className = '',
  disabled = false,
  title,
}: ToggleProps) {
  return (
    <div
      className={`inline-flex items-center gap-2 ${disabled ? 'text-muted' : 'text-secondary'} ${size === 'md' ? 'text-sm' : 'text-xs'} ${className}`}
      title={title}
    >
      {label && <span className="select-none">{label}</span>}
      <SegmentedControl
        size={size}
        disabled={disabled}
        options={[{ label: 'On', value: 'on' }, { label: 'Off', value: 'off' }]}
        value={checked ? 'on' : 'off'}
        onChange={(v) => onChange(v === 'on')}
      />
    </div>
  )
}
