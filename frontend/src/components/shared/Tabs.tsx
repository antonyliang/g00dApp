import type { ReactNode } from 'react';

type TabsProps<Id extends string> = {
  tabs: { id: Id; label: string; content: ReactNode }[]
  active: Id
  onChange: (id: Id) => void
  rightSlot: ReactNode
}

export function Tabs<Id extends string>({ tabs, active, onChange, rightSlot }: TabsProps<Id>) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-b border-primary">
        {tabs.map(t => (
          <button type="button" key={t.id} aria-pressed={active === t.id} onClick={() => onChange(t.id)}
            className={`px-1 py-2 border-b-[3px] whitespace-nowrap text-sm font-semibold transition-colors ${active === t.id ? 'border-[var(--shell-accent)] text-primary' : 'border-transparent text-secondary hover:text-primary'}`}>
            {t.label}
          </button>
        ))}
        <div className="ml-auto">{rightSlot}</div>
      </div>
      <div>{tabs.find(t => t.id === active)?.content}</div>
    </div>
  )
}
