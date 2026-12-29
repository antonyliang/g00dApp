type StatTileProps = {
  label: string
  value: string
  detail?: string
}

export function StatTile({ label, value, detail }: StatTileProps) {
  return (
    <div className="p-3 rounded border border-primary bg-surface-2 min-w-0">
      <div className="text-xs text-secondary">{label}</div>
      <div className="text-xl font-medium text-primary truncate" title={value}>{value}</div>
      {detail && <div className="text-xs text-secondary mt-0.5">{detail}</div>}
    </div>
  )
}
