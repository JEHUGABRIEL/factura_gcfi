import { useEffect, useId, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import type { Invoice, Payment } from '../db/db'
import { paymentMethodOptions } from '../config/company'
import { formatAmount } from '../lib/format'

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
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10))
  const [paymentMethod, setPaymentMethod] = useState(paymentMethodOptions[0]?.label ?? 'Espèces')
  const [reference, setReference] = useState('')
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmOverpayment, setConfirmOverpayment] = useState(false)
  useEffect(() => { dialog.current?.showModal() }, [])
  const numericAmount = Number(amount)
  const overpayment = numericAmount - balance

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!invoice.id || !Number.isSafeInteger(numericAmount) || numericAmount <= 0 || !date || !paymentMethod) {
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
      await onSave({ invoiceId: invoice.id, amount: numericAmount, date, paymentMethod, reference: reference.trim() || undefined, notes: notes.trim() || undefined })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Enregistrement du paiement impossible.')
    } finally { setBusy(false) }
  }

  return <dialog ref={dialog} aria-labelledby={titleId} className="m-auto w-[calc(100%-2rem)] max-w-lg rounded-2xl bg-transparent p-0 backdrop:bg-black/50" onCancel={e => { e.preventDefault(); if (!busy) onClose() }}>
    <form onSubmit={submit} className="ui-modal space-y-4">
      <header><h2 id={titleId} className="text-lg font-bold">Enregistrer un paiement</h2><p className="text-sm text-stone-600">{invoice.number} · Solde {formatAmount(balance)} FCFA</p></header>
      <label className="block text-sm font-medium">Montant (FCFA)<input className="mt-1 w-full rounded-lg border p-2" type="number" min="1" step="1" required value={amount} onChange={e => setAmount(e.target.value)} /></label>
      {overpayment > 0 && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Le montant dépasse le solde. Un trop-perçu de {formatAmount(overpayment)} FCFA sera enregistré.</p>}
      <label className="block text-sm font-medium">Date<input className="mt-1 w-full rounded-lg border p-2" type="date" required value={date} onChange={e => setDate(e.target.value)} /></label>
      <label className="block text-sm font-medium">Moyen de paiement<select className="mt-1 w-full rounded-lg border p-2" value={paymentMethod} onChange={e => setPaymentMethod(e.target.value)}>{paymentMethodOptions.map(o => <option key={o.id} value={o.label}>{o.label}</option>)}</select></label>
      <label className="block text-sm font-medium">Numéro de transaction<input className="mt-1 w-full rounded-lg border p-2" value={reference} onChange={e => setReference(e.target.value)} /></label>
      <label className="block text-sm font-medium">Note<textarea className="mt-1 w-full rounded-lg border p-2" rows={2} value={notes} onChange={e => setNotes(e.target.value)} /></label>
      {confirmOverpayment && overpayment > 0 && <p role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">Confirmer l’enregistrement du trop-perçu de {formatAmount(overpayment)} FCFA ?</p>}
      {error && <p role="alert" className="text-sm text-brand-red">{error}</p>}
      <div className="flex justify-end gap-2"><button type="button" disabled={busy} className="rounded-lg border px-4 py-2" onClick={onClose}>Annuler</button><button type="submit" disabled={busy} className="rounded-lg bg-brand-red px-4 py-2 font-semibold text-white">{busy ? 'Enregistrement…' : confirmOverpayment && overpayment > 0 ? 'Confirmer le trop-perçu' : 'Enregistrer'}</button></div>
    </form>
  </dialog>
}
