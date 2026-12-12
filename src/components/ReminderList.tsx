import { Link } from 'react-router-dom'
import { clientName } from '../lib/document'
import { formatAmount, formatDate } from '../lib/format'
import { statusLabel } from '../lib/invoiceStatus'
import type { InvoiceReminder } from '../lib/reminders'

export default function ReminderList({ rows, markRead, close }: {
  rows: InvoiceReminder[]; markRead: (rows: InvoiceReminder[]) => void; close?: () => void
}) {
  if (!rows.length) return <p className="py-4 text-gray-600">Aucun rappel à afficher.</p>
  return <ul className="divide-y">{rows.map(r => <li key={r.id} className="space-y-2 py-4">
    <div className="flex flex-wrap items-center gap-2">
      <strong>Facture {r.invoice.number}</strong>
      <span className={'rounded px-2 py-1 text-xs ' + (r.offset > 0 ? 'bg-red-100 text-red-800' : r.offset < 0 ? 'bg-orange-100 text-orange-800' : 'bg-blue-100 text-blue-800')}>
        {r.offset > 0 ? 'En retard' : r.offset < 0 ? 'Bientôt' : 'Aujourd’hui'}
      </span>
    </div>
    <p>{clientName(r.invoice)} · {formatAmount(r.invoice.total)} · {statusLabel(r.invoice.status)}</p>
    <p>Échéance le {formatDate(r.invoice.dueDate)}</p>
    <div className="flex gap-4 text-sm"><Link className="underline" to={'/invoices/' + r.invoiceId} onClick={close}>Voir la facture</Link>
      {r.read ? <span>Lu</span> : <button className="underline" onClick={() => markRead([r])}>Marquer comme lu</button>}
    </div>
  </li>)}</ul>
}
