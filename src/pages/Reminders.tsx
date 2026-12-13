import { useState } from 'react'
import { CalendarDays, CheckCheck } from 'lucide-react'
import ReminderList from '../components/ReminderList'
import Pagination from '../components/Pagination'
import { usePagination } from '../hooks/usePagination'
import { useReminders } from '../hooks/useReminders'
import { clientName } from '../lib/document'
import { INVOICE_STATUSES, WORKFLOW_STATUSES } from '../lib/invoiceStatus'

const periods = ['Bientôt', 'Aujourd’hui', 'En retard'] as const
const periodOf = (offset: number) => periods[offset < 0 ? 0 : offset === 0 ? 1 : 2]
const field = 'mt-1.5 block h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm font-normal text-gray-900 focus:border-brand-red focus:outline-brand-red'

export default function Reminders() {
  const { items, markRead } = useReminders()
  const [tab, setTab] = useState<typeof periods[number]>('Bientôt')
  const [client, setClient] = useState('')
  const [status, setStatus] = useState('')
  const [amount, setAmount] = useState('')
  const filtered = items.filter(({ invoice }) =>
    clientName(invoice).toLocaleLowerCase('fr').includes(client.trim().toLocaleLowerCase('fr')) &&
    (!status || invoice.status === status) && (!amount || invoice.total === Number(amount)))
  const rows = filtered.filter(row => periodOf(row.offset) === tab)
  const pagination = usePagination(rows, JSON.stringify([tab, client, status, amount]))
  return <section className="space-y-3">
    <header className="flex items-center gap-4">
      <span className="rounded-xl border border-red-100 bg-red-50 p-3 text-brand-red"><CalendarDays size={24} /></span>
      <h1 className="text-3xl font-bold tracking-tight">Rappels</h1>
    </header>
    <div className="ui-card overflow-hidden">
      <div className="flex overflow-x-auto border-b border-gray-200 px-3 sm:px-6">
        {periods.map(period => <button key={period} aria-pressed={tab === period} onClick={() => setTab(period)}
          className={'flex shrink-0 items-center gap-2 border-b-2 px-2 py-4 text-sm font-semibold sm:px-4 ' + (tab === period ? 'border-brand-red text-brand-red' : 'border-transparent text-gray-600 hover:text-brand-black')}>
          {period}<span className={'rounded-full px-2 text-xs leading-5 ' + (tab === period ? 'bg-red-50' : 'bg-gray-100')}>{filtered.filter(r => periodOf(r.offset) === period).length}</span>
        </button>)}
      </div>
      <div className="grid gap-3 border-b border-gray-200 bg-gray-50/70 p-4 text-xs font-semibold text-gray-700 sm:grid-cols-[2fr_1fr_1fr] sm:px-6">
        <label>Client<input type="search" placeholder="Rechercher un client" className={field} value={client} onChange={e => setClient(e.target.value)} /></label>
        <label>Statut<select className={field} value={status} onChange={e => setStatus(e.target.value)}><option value="">Tous les statuts</option>
          {[...INVOICE_STATUSES, ...WORKFLOW_STATUSES].map(s => <option key={s.value} value={s.value}>{s.label}</option>)}</select></label>
        <label>Montant (FCFA)<input className={field} placeholder="Tous les montants" type="number" min="0" value={amount} onChange={e => setAmount(e.target.value)} /></label>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 px-5 py-3">
        <span className="text-sm font-medium">{rows.length} rappel{rows.length > 1 ? 's' : ''}</span>
        <button className="inline-flex items-center gap-2 rounded-md px-2 py-1.5 text-xs font-semibold hover:bg-gray-100 disabled:text-gray-500" disabled={!rows.some(r => !r.read)} onClick={() => void markRead(rows)}><CheckCheck size={16} />Marquer tous comme lus</button>
      </div>
      <ReminderList rows={pagination.items} markRead={markRead} />
      <div className="px-4"><Pagination {...pagination} /></div>
    </div>
  </section>
}
