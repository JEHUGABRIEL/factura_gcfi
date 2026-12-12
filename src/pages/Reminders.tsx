import { useState } from 'react'
import ReminderList from '../components/ReminderList'
import { useReminders } from '../hooks/useReminders'
import { clientName } from '../lib/document'
import { INVOICE_STATUSES, WORKFLOW_STATUSES } from '../lib/invoiceStatus'

export default function Reminders() {
  const { items, markRead } = useReminders()
  const [tab, setTab] = useState('Bientôt')
  const [client, setClient] = useState('')
  const [status, setStatus] = useState('')
  const [amount, setAmount] = useState('')
  const rows = items.filter(({ invoice, offset }) =>
    (tab === 'Bientôt' ? offset < 0 : tab === 'Aujourd’hui' ? offset === 0 : offset > 0) &&
    clientName(invoice).toLocaleLowerCase('fr').includes(client.trim().toLocaleLowerCase('fr')) &&
    (!status || invoice.status === status) && (!amount || invoice.total === Number(amount)))
  return <section className="space-y-4"><h1 className="text-2xl font-bold">Rappels</h1>
    <div className="flex gap-2">{['Bientôt', 'Aujourd’hui', 'En retard'].map(t =>
      <button key={t} aria-pressed={tab === t} className={'rounded border px-3 py-2 ' + (tab === t ? 'bg-brand-black text-white' : '')} onClick={() => setTab(t)}>{t}</button>)}</div>
    <div className="flex flex-wrap gap-3">
      <label>Client <input className="rounded border p-2" value={client} onChange={e => setClient(e.target.value)} /></label>
      <label>Statut <select className="rounded border p-2" value={status} onChange={e => setStatus(e.target.value)}><option value="">Tous</option>
        {[...INVOICE_STATUSES, ...WORKFLOW_STATUSES].map(s => <option key={s.value} value={s.value}>{s.label}</option>)}</select></label>
      <label>Montant (FCFA) <input className="w-32 rounded border p-2" type="number" min="0" value={amount} onChange={e => setAmount(e.target.value)} /></label>
    </div>
    <button className="underline disabled:opacity-50" disabled={!rows.some(r => !r.read)} onClick={() => void markRead(rows)}>Marquer tous comme lus</button>
    <ReminderList rows={rows} markRead={markRead} />
  </section>
}
