import type { MouseEvent } from 'react'

type ScenarioResizeHandleProps = { onMouseDown: (event: MouseEvent) => void; onReset?: () => void }

/** Sits on the right edge of a relatively positioned scenario header cell. */
export function ScenarioResizeHandle({ onMouseDown, onReset }: ScenarioResizeHandleProps) {
  return (
    <div
      onMouseDown={onMouseDown}
      onDoubleClick={onReset}
      title="Drag to resize, double-click to fit scenario names"
      className="absolute top-0 right-0 h-full w-2 cursor-col-resize group"
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize scenario column"
    >
      <div className="h-full w-px bg-border-secondary group-hover:bg-accent" />
    </div>
  )
}
