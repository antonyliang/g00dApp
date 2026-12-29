import type { ReactNode } from 'react';

type FieldProps = { label: string; children: ReactNode }

export function Field({ label, children }: FieldProps) {
  return (
    <label className="flex items-center gap-3">
      <div className="w-48 text-sm text-primary">{label}</div>
      <div className="flex-1">{children}</div>
    </label>
  )
}
