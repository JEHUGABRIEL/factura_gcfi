import { AlertTriangle, Trash2 } from 'lucide-react'
import { useEffect, useId, useRef } from 'react'

type Props = {
  open: boolean
  onClose: () => void
  onConfirm: () => void
  title: string
  message: string
  confirmLabel?: string
  variant?: 'danger' | 'warning'
  loading?: boolean
}

export default function ConfirmModal({
  open,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = 'Supprimer',
  variant = 'danger',
  loading = false,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const messageId = useId()
  useEffect(() => {
    const element = dialog.current
    if (open && element && !element.open) element.showModal()
    if (!open && element?.open) element.close()
  }, [open])

  const Icon = variant === 'danger' ? Trash2 : AlertTriangle
  const iconBg = variant === 'danger' ? 'bg-brand-red' : 'bg-amber-100'

  return (
    <dialog
      ref={dialog}
      className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-2xl bg-transparent p-0 backdrop:bg-black/50"
      role="alertdialog"
      aria-labelledby={titleId}
      aria-describedby={messageId}
      onCancel={event => {
        event.preventDefault()
        if (!loading) onClose()
      }}
    >
      <div className="w-full max-w-sm ui-modal">
        <div className="flex items-start gap-3">
          <span className={`mt-0.5 rounded p-2 text-white ${iconBg}`}>
            <Icon className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h2 id={titleId} className="text-lg font-bold text-brand-black">{title}</h2>
            <p id={messageId} className="mt-1 whitespace-pre-line text-sm text-gray-600">{message}</p>
          </div>
        </div>
        <div className="mt-6 flex justify-end gap-3">
          <button
            type="button"
            autoFocus
            disabled={loading}
            onClick={onClose}
            className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100"
          >
            Annuler
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={onConfirm}
            className="rounded-lg bg-brand-red px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60"
          >
            {loading ? 'Traitement…' : confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  )
}
