import { useEffect, useId, useRef } from 'react'
import { Button } from './Button'

interface ConfirmDialogProps {
  open: boolean
  title: string
  detail: string
  confirmLabel: string
  cancelLabel?: string
  confirmVariant?: 'danger' | 'primary'
  loading?: boolean
  onConfirm: () => void | Promise<unknown>
  onClose: () => void
}

export function ConfirmDialog({
  open,
  title,
  detail,
  confirmLabel,
  cancelLabel = '返回',
  confirmVariant = 'danger',
  loading,
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const previousFocusRef = useRef<HTMLElement | null>(null)
  const openRef = useRef(open)
  const titleId = useId()

  useEffect(() => {
    openRef.current = open
    const dialog = ref.current
    if (!dialog) return
    if (open) {
      const active = document.activeElement
      if (active instanceof HTMLElement && !dialog.contains(active)) {
        previousFocusRef.current = active
      }
      if (!dialog.open) {
        if (typeof dialog.showModal === 'function') {
          dialog.showModal()
        } else {
          dialog.setAttribute('open', '')
        }
      }
    } else {
      if (dialog.open || dialog.hasAttribute('open')) {
        if (typeof dialog.close === 'function') {
          dialog.close()
        } else {
          dialog.removeAttribute('open')
        }
      }
      const target = previousFocusRef.current
      previousFocusRef.current = null
      if (target && target.isConnected) {
        target.focus()
      }
    }
  }, [open])

  return (
    <dialog
      ref={ref}
      className="dialog dialog--confirm"
      onClose={() => {
        if (openRef.current) {
          onClose()
        }
      }}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      aria-labelledby={titleId}
    >
      {open && (
        <>
          <h2 id={titleId}>{title}</h2>
          <p>{detail}</p>
          <div className="dialog__actions">
            <Button onClick={onClose} disabled={loading}>
              {cancelLabel}
            </Button>
            <Button
              variant={confirmVariant}
              loading={loading}
              onClick={onConfirm}
            >
              {confirmLabel}
            </Button>
          </div>
        </>
      )}
    </dialog>
  )
}
