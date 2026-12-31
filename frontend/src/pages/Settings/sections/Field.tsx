import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

type FieldProps = { label: string; icon: LucideIcon; children: ReactNode }

export function Field({ label, icon: Icon, children }: FieldProps) {
  return (
    <label className="grid min-w-0 gap-2">
      <span className="flex items-center gap-2 text-sm font-semibold">
        <Icon size={16} className="text-accent-light" aria-hidden="true" /> {label}
      </span>
      {children}
    </label>
  )
}
