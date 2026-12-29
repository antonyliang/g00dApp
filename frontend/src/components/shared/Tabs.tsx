import type { ReactNode } from 'react';

export type Tab = { id: string; label: string; content: ReactNode }

type TabsProps = { tabs: Tab[]; active: string; onChange: (id: string) => void; rightSlot?: ReactNode; leftSlot?: ReactNode }

export function Tabs({ tabs, active, onChange, rightSlot, leftSlot }: TabsProps) {
  const tabButtons = tabs.map(t => (
    <button type="button" key={t.id} aria-pressed={active === t.id} onClick={() => onChange(t.id)}
      className={`px-1 py-2 border-b-[3px] whitespace-nowrap text-sm font-semibold transition-colors ${active === t.id ? 'border-[var(--shell-accent)] text-primary' : 'border-transparent text-secondary hover:text-primary'}`}>
      {t.label}
    </button>
  ))
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-b border-primary">
        {leftSlot}
        {leftSlot ? (
          // With a left slot (e.g. a title), group the tabs and right slot together on the right.
          <div className="ml-auto flex flex-wrap items-center gap-x-5 gap-y-1">
            {tabButtons}
            {rightSlot}
          </div>
        ) : (
          <>
            {tabButtons}
            {rightSlot && <div className="ml-auto flex items-center gap-2">{rightSlot}</div>}
          </>
        )}
      </div>
      <div>{tabs.find(t => t.id === active)?.content}</div>
    </div>
  )
}
