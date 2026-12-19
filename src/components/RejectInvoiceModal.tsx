import { useState } from 'react'
import type { FormEvent } from 'react'

type Props = {
  open: boolean
  invoiceNumber: string
  onClose: () => void
  onReject: (reason: string) => Promise<void>
  cancellation?: boolean
}

/**
 * Saisie du motif de rejet (ticket 73). Partagée par la fiche facture et la
 * page des demandes d'approbation ; le parent se contente d'appeler
 * `rejectInvoice` et laisse la modale gérer l'attente et l'erreur.
 */
export default function RejectInvoiceModal({
  open,
  invoiceNumber,
  onClose,
  onReject,
  cancellation = false,
}: Props) {
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!open) return null
  const validReason = reason.trim().length >= (cancellation ? 10 : 1)

  function close() {
    if (busy) return
    setReason('')
    setError(null)
    onClose()
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!validReason || busy) return

    setBusy(true)
    setError(null)
    try {
      await onReject(reason)
      setReason('')
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Rejet impossible.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
    >
      <form
        onSubmit={(event) => void handleSubmit(event)}
        className="w-full max-w-md ui-modal"
      >
        <h2 className="text-lg font-bold text-brand-black">
          {cancellation ? 'Annuler le document' : 'Rejeter la facture'} {invoiceNumber}
        </h2>
        <p className="mt-1 text-sm text-gray-600">
          {cancellation
            ? 'Cette action est irréversible. Le document sera marqué « Annulé ». Vous pourrez créer un nouveau document à la place.'
            : 'Indiquez le motif du rejet : il sera enregistré dans l’historique et affiché sur la fiche.'}
        </p>
        <label
          htmlFor="rejection-reason"
          className="mt-4 block text-sm font-medium text-brand-black"
        >
          {cancellation ? 'Motif d’annulation (10 caractères minimum)' : 'Motif'}
        </label>
        <textarea
          id="rejection-reason"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          rows={4}
          required
          autoFocus
          className="mt-1 w-full rounded border border-gray-300 bg-brand-white px-3 py-2 text-sm text-brand-black outline-none focus:border-brand-red"
        />
        {error && <p className="mt-2 text-sm text-brand-red">{error}</p>}
        <div className="mt-6 flex justify-end gap-3">
          <button
            type="button"
            onClick={close}
            disabled={busy}
            className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100 disabled:opacity-60"
          >
            Annuler
          </button>
          <button
            type="submit"
            disabled={busy || !validReason}
            className="rounded-lg bg-brand-red px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60"
          >
            {busy ? 'Enregistrement…' : cancellation ? 'Confirmer l’annulation' : 'Rejeter la facture'}
          </button>
        </div>
      </form>
    </div>
  )
}
