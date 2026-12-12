import { ArrowUpRight, BellOff, Check } from 'lucide-react'
import { Link } from 'react-router-dom'
import { clientName } from '../lib/document'
import { formatAmount, formatDate } from '../lib/format'
import { statusLabel } from '../lib/invoiceStatus'
import type { InvoiceReminder } from '../lib/reminders'

export default function ReminderList({ rows, markRead, close }: {
  rows: InvoiceReminder[]; markRead: (rows: InvoiceReminder[]) => void; close?: () => void
}) {
  if (!rows.length) return <div className="flex flex-col items-center gap-3 px-5 py-14 text-center">
    <span className="rounded-full bg-gray-100 p-3 text-gray-500"><BellOff size={22} /></span>
    <p className="text-sm font-medium text-gray-600">{close ? 'Tous les rappels sont lus.' : 'Aucun rappel pour cette sélection.'}</p>
  </div>
  return <ul className="divide-y divide-gray-100">{rows.map(r => <li key={r.id} className="space-y-3 px-5 py-5">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <strong className="break-all text-sm">Facture {r.invoice.number}</strong>
      <span className={'rounded-full px-2.5 py-1 text-xs font-semibold ' + (r.offset > 0 ? 'bg-red-50 text-red-800' : r.offset < 0 ? 'bg-amber-50 text-amber-800' : 'bg-blue-50 text-blue-800')}>
        {r.offset > 0 ? 'En retard' : r.offset < 0 ? 'Bientôt' : 'Aujourd’hui'}
      </span>
    </div>
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm">
      <p>{clientName(r.invoice)}</p><p className="font-semibold tabular-nums">{formatAmount(r.invoice.total)}</p>
    </div>
    <p className="text-xs text-gray-600">Échéance le {formatDate(r.invoice.dueDate)} · {statusLabel(r.invoice.status)}</p>
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
      <Link className="inline-flex items-center gap-1 text-brand-red hover:underline" to={'/invoices/' + r.invoiceId} onClick={close}>Voir la facture <ArrowUpRight size={15} /></Link>
      {r.read ? <span className="text-gray-500">Lu</span> : <button className="inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-gray-600 hover:bg-gray-100" onClick={() => markRead([r])}><Check size={14} />Marquer comme lu</button>}
    </div>
  </li>)}</ul>
}
