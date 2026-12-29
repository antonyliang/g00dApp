import type { ReactNode } from 'react';

export type Tab = { id: string; label: string; content: ReactNode }

type TabsProps = { tabs: Tab[]; active: string; onChange: (id: string) => void; rightSlot?: ReactNode; leftSlot?: ReactNode }

export function Tabs({ tabs, active, onChange, rightSlot, leftSlot }: TabsProps) {
  const tabButtons = tabs.map(t => (
    <button key={t.id} onClick={() => onChange(t.id)}
      className={`px-3 py-1 rounded ${active === t.id ? 'bg-surface-3' : 'hover:bg-surface-3'}`}>
      {t.label}
    </button>
  ))
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        {leftSlot}
        {leftSlot ? (
          // With a left slot (e.g. a title), group the tabs and right slot together on the right.
          <div className="ml-auto flex items-center gap-2">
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
