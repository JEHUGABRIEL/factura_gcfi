import { useEffect, useId, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import type { Invoice, Payment } from '../db/db'
import { company } from '../config/company'
import { formatAmount } from '../lib/format'
import { isPaymentDetailsLocked, paymentFieldsForOption, paymentMethodOptionId } from '../lib/paymentMethods'
import PaymentMethodFields from './PaymentMethodFields'

type Props = {
  invoice: Invoice
  balance: number
  onClose: () => void
  onSave: (payment: Pick<Payment, 'invoiceId' | 'amount' | 'date' | 'paymentMethod' | 'reference' | 'notes'>) => Promise<void>
}

export default function PaymentModal({ invoice, balance, onClose, onSave }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const [amount, setAmount] = useState(String(Math.max(0, balance)))
  const [date, setDate] = useState(() => {
    const now = new Date()
    return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
  })
  const [paymentMethod, setPaymentMethod] = useState(invoice.paymentMethod?.trim() || company.defaultPaymentMethod)
  const [methodId, setMethodId] = useState(() => paymentMethodOptionId(paymentMethod))
  const [details, setDetails] = useState(() => invoice.paymentDetails ?? paymentFieldsForOption(methodId, paymentMethod).details)
  const [reference, setReference] = useState('')
  const [detailsLocked, setDetailsLocked] = useState(() => isPaymentDetailsLocked(methodId))
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmOverpayment, setConfirmOverpayment] = useState(false)
  useEffect(() => {
    const element = dialog.current
    if (element && !element.open) element.showModal()
  }, [])
  const numericAmount = Number(amount)
  const overpayment = numericAmount - balance
  const field = 'mt-1 block w-full min-w-0 rounded border border-gray-300 px-2 py-1.5 text-sm'

  function changeMethod(id: string) {
    const next = paymentFieldsForOption(id, paymentMethod)
    setMethodId(id)
    setPaymentMethod(next.label)
    setDetails(next.details)
    setDetailsLocked(next.locked)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    if (!invoice.id || !Number.isSafeInteger(numericAmount) || numericAmount <= 0 || !date || !paymentMethod.trim()) {
      setError('Vérifiez le montant, la date et le moyen de paiement.')
      return
    }
    if (overpayment > 0 && !confirmOverpayment) {
      setConfirmOverpayment(true)
      return
    }
    setBusy(true)
    setError(null)
    try {
      // Les coordonnées du moyen de paiement ne sont pas une référence de transaction.
      const paymentNotes = [details.trim() && `Détails du moyen de paiement : ${details.trim()}`, notes.trim()]
        .filter(Boolean).join('\n')
      await onSave({
        invoiceId: invoice.id,
        amount: numericAmount,
        date,
        paymentMethod: paymentMethod.trim(),
        reference: reference.trim() || undefined,
        notes: paymentNotes || undefined,
      })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Enregistrement du paiement impossible.')
    } finally { setBusy(false) }
  }

  return <dialog ref={dialog} aria-labelledby={titleId} className="m-auto w-[calc(100%-1rem)] max-w-xl rounded-2xl bg-transparent p-0 backdrop:bg-black/50 sm:w-[calc(100%-2rem)]" onCancel={e => { e.preventDefault(); if (!busy) onClose() }}>
    <form onSubmit={submit} className="ui-modal space-y-2.5 !p-3 sm:!p-4">
      <header><h2 id={titleId} className="text-lg font-bold">Enregistrer un paiement</h2><p className="text-sm text-stone-600">{invoice.number} · Solde {formatAmount(balance)} FCFA</p></header>
      <div className="grid grid-cols-2 gap-2.5">
        <label className="min-w-0 text-sm font-medium">Montant (FCFA)
          <input className={field} type="number" min="1" step="1" required value={amount}
            onChange={event => { setAmount(event.target.value); setConfirmOverpayment(false) }} />
        </label>
        <label className="min-w-0 text-sm font-medium">Date
          <input className={field} type="date" required value={date} onChange={event => setDate(event.target.value)} />
        </label>
      </div>
      {overpayment > 0 && <p role="status" className="rounded bg-amber-50 p-2 text-xs text-amber-950">
        {confirmOverpayment ? 'Confirmez' : 'Trop-perçu prévu'} · {formatAmount(overpayment)} FCFA
      </p>}
      <PaymentMethodFields methodId={methodId} method={paymentMethod} details={details}
        detailsLocked={detailsLocked} onMethodChange={changeMethod} onLabelChange={setPaymentMethod}
        onDetailsChange={setDetails} onUnlock={() => setDetailsLocked(false)} />
      <div className="grid grid-cols-2 gap-2.5">
        <label className="min-w-0 text-sm font-medium">Réf. transaction
          <input className={field} value={reference} placeholder="Facultative" onChange={event => setReference(event.target.value)} />
        </label>
        <label className="min-w-0 text-sm font-medium">Note
          <textarea className={`${field} resize-none`} rows={1} value={notes} placeholder="Facultative" onChange={event => setNotes(event.target.value)} />
        </label>
      </div>
      {error && <p role="alert" className="text-sm text-brand-red">{error}</p>}
      <div className="sticky bottom-0 flex flex-wrap justify-end gap-2 bg-white pt-1">
        <button type="button" disabled={busy} className="rounded-lg border px-3 py-1.5 text-sm" onClick={onClose}>Annuler</button>
        <button type="submit" disabled={busy} className="rounded-lg bg-brand-red px-3 py-1.5 text-sm font-semibold text-white">{busy ? 'Enregistrement…' : confirmOverpayment && overpayment > 0 ? 'Confirmer le trop-perçu' : 'Enregistrer'}</button>
      </div>
    </form>
  </dialog>
}
