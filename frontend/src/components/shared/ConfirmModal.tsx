import { AlertTriangle } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button } from './Button'
import { Modal } from './Modal'

type ConfirmModalProps = {
  onClose: () => void
  /** Runs on confirm; the dialog closes itself afterwards. */
  onConfirm: () => void
  title: string
  /** What is about to happen, shown in the warning box. */
  message: ReactNode
  /** Names the action rather than agreeing with it: "Stop tracking", not "OK". */
  confirmLabel: string
}

/**
 * A yes/no gate in front of a destructive action, in the shape the settings
 * modals already use: warning box, Cancel on the left, the action on the right.
 *
 * Mount it only while the confirmation is pending — it has no closed state of
 * its own, so the caller's "what is pending" state is the single source of truth.
 */
export function ConfirmModal({ onClose, onConfirm, title, message, confirmLabel }: ConfirmModalProps) {
  return (
    <Modal isOpen onClose={onClose} title={title} width={400} height="auto">
      <div className="p-6 space-y-6">
        <div className="flex items-start gap-3 p-3 bg-surface-3 rounded border border-accent/20">
          <AlertTriangle className="text-accent shrink-0 mt-0.5" size={18} />
          <div className="text-sm text-secondary">{message}</div>
        </div>

        <div className="flex justify-end gap-3 pt-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" onClick={() => { onConfirm(); onClose() }}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </Modal>
  )
}
