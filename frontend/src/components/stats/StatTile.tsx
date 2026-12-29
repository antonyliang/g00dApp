type StatTileProps = {
  label: string
  value: string
  detail?: string
  featured?: boolean
}

export function StatTile({ label, value, detail, featured = false }: StatTileProps) {
  return (
    <div className={featured ? 'min-w-0' : 'min-w-0 rounded-xl border border-primary bg-surface-2 p-3'}>
      <div className="text-xs text-secondary">{label}</div>
      <div className={`truncate text-primary ${featured ? 'text-3xl font-semibold tracking-tight' : 'text-xl font-medium'}`} title={value}>{value}</div>
      {detail && <div className="mt-0.5 text-xs text-secondary">{detail}</div>}
    </div>
  )
}
