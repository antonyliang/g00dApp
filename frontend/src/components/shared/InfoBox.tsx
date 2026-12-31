import { ChevronUp, Info } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useUIState } from '../../hooks/useUIState'

const HEADER_HEIGHT = 44

type InfoBoxProps = {
  /** Keys the saved collapsed state. */
  id: string
  title: string
  info: ReactNode
  headerControls: ReactNode
  height: number
  children: ReactNode
}

export function InfoBox({ id, title, info, headerControls, height, children }: InfoBoxProps) {
  const [showInfo, setShowInfo] = useState(false)
  const [collapsed, setCollapsed] = useUIState<boolean>(`InfoBox:${id}`, false)

  return (
    <div className="bg-surface-2 rounded border border-primary overflow-hidden transition-all duration-150 ease-out flex flex-col" style={{ height: collapsed ? HEADER_HEIGHT : height }}>
      <div className="flex items-center justify-between px-3 h-[44px] border-b border-primary shrink-0">
        <div className="text-sm font-medium text-primary truncate" title={title}>{title}</div>
        <div className="flex items-center gap-2">
          {headerControls}
          <button
            aria-label={collapsed ? 'Expand' : 'Collapse'}
            aria-expanded={!collapsed}
            className="p-1 rounded hover:bg-surface-3 text-primary"
            onClick={() => { setCollapsed(c => !c); setShowInfo(false); }}
            title={collapsed ? 'Expand' : 'Collapse'}
          >
            <ChevronUp size={16} className={`transition-transform ${collapsed ? 'rotate-180' : ''}`} />
          </button>
          <button
            aria-label="Info"
            className="p-1 rounded hover:bg-surface-3 text-primary"
            onClick={() => setShowInfo(v => !v)}
            title={showInfo ? 'Show details' : 'Show info'}
            aria-expanded={showInfo}
            disabled={collapsed}
          >
            <Info size={16} />
          </button>
        </div>
      </div>
      <div className="flex-1 overflow-hidden min-h-0">
        <div className="h-full overflow-hidden">{showInfo ? info : children}</div>
      </div>
    </div>
  )
}
