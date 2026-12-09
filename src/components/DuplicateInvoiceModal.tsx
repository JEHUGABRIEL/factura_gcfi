import { useState } from 'react'
import type { FormEvent } from 'react'
import CopyIcon from './CopyIcon'
import type { DocumentType, Invoice } from '../db/db'
import { formatDate } from '../lib/format'
import { duplicateInvoice } from '../lib/invoices'

type Props = {
  invoice: Invoice
  onClose: () => void
  onDuplicated: (id: string) => void
}

const fieldClass =
  'rounded border border-gray-300 bg-brand-white px-3 py-2 text-sm text-brand-black outline-none focus:border-brand-red'

/** Date locale du jour au format AAAA-MM-JJ, sans décalage UTC. */
function todayISO(): string {
  const now = new Date()
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000)
  return local.toISOString().slice(0, 10)
}

export default function DuplicateInvoiceModal({
  invoice,
  onClose,
  onDuplicated,
}: Props) {
  const today = todayISO()
  const [documentType, setDocumentType] = useState<DocumentType>(
    invoice.documentType,
  )
  const [useToday, setUseToday] = useState(true)
  const [date, setDate] = useState(today)
  const [keepNotes, setKeepNotes] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const selectedDate = useToday ? todayISO() : date
    if (!selectedDate) {
      setError('Choisissez une date.')
      return
    }

    setSaving(true)
    setError(null)
    try {
      const id = await duplicateInvoice(invoice, {
        documentType,
        date: selectedDate,
        keepNotes,
      })
      onDuplicated(id)
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Duplication impossible.',
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="duplicate-title"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-lg rounded-lg bg-brand-white p-6 shadow-xl"
      >
        <div className="flex items-start gap-3">
          <span className="mt-0.5 rounded bg-brand-gray p-2 text-brand-red">
            <CopyIcon className="h-5 w-5" />
          </span>
          <div>
            <h2
              id="duplicate-title"
              className="text-lg font-bold text-brand-black"
            >
              Dupliquer {invoice.number}
            </h2>
            <p className="mt-1 text-sm text-gray-600">
              {invoice.lines.length} ligne(s) · {invoice.clientSnapshot.name}
            </p>
          </div>
        </div>

        <fieldset className="mt-5">
          <legend className="text-sm font-semibold text-brand-black">
            Dupliquer en tant que
          </legend>
          <div className="mt-2 flex flex-wrap gap-4">
            <label className="flex items-center gap-2 text-sm text-brand-black">
              <input
                type="radio"
                name="duplicate-document-type"
                value="invoice"
                checked={documentType === 'invoice'}
                onChange={() => setDocumentType('invoice')}
                className="accent-brand-red"
              />
              Facture
            </label>
            <label className="flex items-center gap-2 text-sm text-brand-black">
              <input
                type="radio"
                name="duplicate-document-type"
                value="proforma"
                checked={documentType === 'proforma'}
                onChange={() => setDocumentType('proforma')}
                className="accent-brand-red"
              />
              Proforma
            </label>
          </div>
        </fieldset>

        <fieldset className="mt-5">
          <legend className="text-sm font-semibold text-brand-black">
            Nouvelle date
          </legend>
          <div className="mt-2 space-y-2">
            <label className="flex items-center gap-2 text-sm text-brand-black">
              <input
                type="radio"
                name="duplicate-date"
                checked={useToday}
                onChange={() => setUseToday(true)}
                className="accent-brand-red"
              />
              Date du jour ({formatDate(today)})
            </label>
            <label className="flex items-center gap-2 text-sm text-brand-black">
              <input
                type="radio"
                name="duplicate-date"
                checked={!useToday}
                onChange={() => setUseToday(false)}
                className="accent-brand-red"
              />
              Choisir une date
            </label>
            {!useToday && (
              <input
                type="date"
                required
                value={date}
                onChange={(event) => setDate(event.target.value)}
                className={`${fieldClass} ml-6`}
              />
            )}
          </div>
        </fieldset>

        <label className="mt-5 flex items-center gap-2 text-sm text-brand-black">
          <input
            type="checkbox"
            checked={keepNotes}
            onChange={(event) => setKeepNotes(event.target.checked)}
            className="h-4 w-4 accent-brand-red"
          />
          Conserver les notes (NB)
        </label>

        {error && <p className="mt-4 text-sm text-brand-red">{error}</p>}

        <div className="mt-6 flex justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100"
          >
            Annuler
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded bg-brand-red px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60"
          >
            {saving ? 'Duplication…' : 'Dupliquer'}
          </button>
        </div>
      </form>
    </div>
  )
}
