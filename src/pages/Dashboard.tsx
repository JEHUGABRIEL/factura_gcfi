import TableActions from '../components/TableActions'


import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  ClipboardCheck,
  ArrowRight,
  Clock,
  FileText,
  FilePenLine,
  Plus,
  RefreshCw,
  TriangleAlert,
} from 'lucide-react'
import { db } from '../db/db'
import type { Invoice } from '../db/db'
import { syncPending } from '../lib/sync'
import { formatDate } from '../lib/format'
import { statusLabel } from '../lib/invoiceStatus'
import { FALLBACK_ROLE, ROLE_LABELS } from '../lib/roles'
import { showToast } from '../lib/toast'
import { useAuthStore } from '../store/auth'
import { useSyncStatus } from '../hooks/useSyncStatus'

const DASHBOARD_STATUS_BADGE_CLASS: Record<Invoice['status'], string> = {
  draft: 'bg-gray-100 text-gray-700',
  ready: 'bg-teal-100 text-teal-800',
  sent: 'bg-orange-100 text-orange-700',
  paid: 'bg-green-100 text-green-700',
  partial: 'bg-amber-100 text-amber-800',
  cancelled: 'bg-red-100 text-brand-red',
  converted: 'bg-gray-200 text-gray-700',
  pending_approval: 'bg-violet-100 text-violet-800',
  approved: 'bg-emerald-100 text-emerald-800',
  rejected: 'bg-red-100 text-red-800',
}

function capitalize(value: string): string {
  return value.charAt(0).toLocaleUpperCase('fr-FR') + value.slice(1)
}

function todayLabel(): string {
  return capitalize(
    new Date().toLocaleDateString('fr-FR', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }),
  )
}

export default function Dashboard() {
  const userProfile = useAuthStore((state) => state.userProfile)
  const role = userProfile?.disabled ? null : (userProfile?.role ?? FALLBACK_ROLE)
  const online = useSyncStatus()
  const [syncing, setSyncing] = useState(false)

  const data = useLiveQuery(async () => {
    const [invoices, payments] = await Promise.all([db.invoices.toArray(), db.payments.toArray()])
    const now = new Date()
    const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
    const paidByInvoice = new Map<string, number>()
    for (const payment of payments) {
      if (!payment.deletedAt) paidByInvoice.set(payment.invoiceId, (paidByInvoice.get(payment.invoiceId) ?? 0) + payment.amount)
    }
    const balance = (invoice: Invoice) => invoice.total - (paidByInvoice.get(invoice.id ?? '') ?? 0)
    const monthPaid = payments.filter(p => !p.deletedAt && p.date.slice(0, 7) === month).reduce((sum, p) => sum + p.amount, 0)

    const documents = invoices.filter(invoice => !invoice.deletedAt)
    const latest = [...documents]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 5)

    return {
      invoices: documents.filter(invoice => invoice.documentType !== 'proforma').length,
      drafts: documents.filter(invoice => invoice.status === 'draft').length,
      pendingApproval: documents.filter(invoice => invoice.status === 'pending_approval').length,
      pendingProformas: documents.filter(invoice => invoice.documentType === 'proforma' &&
        invoice.status !== 'converted' && invoice.status !== 'cancelled').length,
      overdueCount: documents.filter(i => i.documentType !== 'proforma' && ['sent','partial'].includes(i.status) && i.dueDate && i.dueDate.slice(0, 10) < today && balance(i) > 0).length,
      collected: monthPaid,
      unpaid: documents.filter(i => ['sent','partial'].includes(i.status)).reduce((sum, i) => sum + balance(i), 0),
      latest,
    }
  }, [])

  if (!data) {
    return <p className="text-sm text-gray-500">Chargement…</p>
  }

  async function handleSync() {
    if (!online) {
      showToast({ type: 'error', message: 'Hors ligne : impossible de synchroniser.' })
      return
    }
    if (syncing) return
    setSyncing(true)
    try {
      const outcome = await syncPending()
      if (!outcome.ok) {
        showToast({ type: 'error', message: outcome.message ?? 'Synchronisation impossible.' })
        return
      }
      const details: string[] = []
      if (outcome.synced > 0) details.push(`${outcome.synced} envoyé(s)`)
      if (outcome.pulled > 0) details.push(`${outcome.pulled} récupéré(s)`)
      showToast({
        type: 'success',
        message:
          details.length === 0
            ? 'Rien à synchroniser.'
            : `${details.join(', ')}.`,
      })
    } catch (err) {
      showToast({ type: 'error', message: err instanceof Error ? err.message : 'Synchronisation impossible.' })
    } finally {
      setSyncing(false)
    }
  }

  const firstName = userProfile?.fullName.trim().split(/\s+/)[0]
  const greetingName =
    firstName || (role ? ROLE_LABELS[role] : 'Utilisateur')

  const cards = [
    { label: 'Factures', value: data.invoices, icon: FileText, iconClass: 'bg-red-50 text-brand-red' },
    { label: 'Encaissé ce mois', value: `${data.collected.toLocaleString('fr-FR')} FCFA`, icon: FileText, iconClass: 'bg-brand-gray text-brand-black' },
    { label: 'Impayés', value: data.unpaid.toLocaleString('fr-FR') + ' FCFA', icon: TriangleAlert, iconClass: 'bg-red-50 text-brand-red' },
    { label: 'Brouillons', value: data.drafts, icon: FilePenLine, iconClass: 'bg-brand-gray text-brand-black' },
    { label: 'À approuver', value: data.pendingApproval, icon: ClipboardCheck, iconClass: 'bg-red-50 text-brand-red' },
    { label: 'Proformas ouvertes', value: data.pendingProformas, icon: Clock, iconClass: 'bg-brand-gray text-brand-black' },
  ]
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-5 border-l-4 border-brand-red pl-4 text-brand-black sm:pl-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-sm font-medium text-stone-600">{todayLabel()}</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">Tableau de bord</h1>
          <p className="mt-2 text-sm text-stone-600">Bienvenue, {greetingName}</p>
        </div>
        <Link
          to="/invoices/new"
          className="inline-flex w-fit items-center gap-2 rounded-xl bg-brand-red px-4 py-2.5 text-sm font-bold text-white hover:bg-red-800"
        >
          <Plus size={17} aria-hidden="true" />
          Nouvelle facture
        </Link>
      </header>
      {data.overdueCount > 0 && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-3">
            <TriangleAlert
              aria-hidden="true"
              className="mt-0.5 h-5 w-5 shrink-0 text-amber-600"
            />
            <p className="text-sm font-medium text-amber-900">
              {data.overdueCount} facture
              {data.overdueCount > 1 ? 's' : ''} arrivée
              {data.overdueCount > 1 ? 's' : ''} à échéance et restant à payer.
            </p>
          </div>
          <Link
            to="/invoices"
            className="self-start rounded-lg border border-amber-300 bg-white/60 px-3 py-1.5 text-sm font-semibold text-amber-900 hover:bg-amber-100 sm:self-auto"
          >
            Voir
          </Link>
        </div>
      )}

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => {
          const Icon = card.icon

          return (
            <div
              key={card.label}
              className="ui-card flex flex-col items-start gap-3 p-4 sm:p-5"
            >
              <span
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${card.iconClass}`}
              >
                <Icon aria-hidden="true" className="h-6 w-6" />
              </span>
              <div className="min-w-0">
                <p className="text-sm text-gray-500">{card.label}</p>
                <p className="mt-2 break-words text-2xl font-bold tabular-nums tracking-tight text-brand-black">
                  {card.value}
                </p>
              </div>
            </div>
          )
        })}
      </section>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_16rem]">
      <section className="ui-card min-w-0 overflow-hidden">
        <div className="flex items-center justify-between border-b border-gray-100 px-6 py-5">
          <h2 className="text-lg font-semibold text-brand-black">
            Derniers documents
          </h2>
          <Link
            to="/invoices"
            className="text-sm font-medium text-brand-red hover:underline"
          >
            Tout voir
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table role="table" className="mobile-card-table recent-documents-table w-full text-left text-sm">
            <thead role="rowgroup">
              <tr role="row" className="ui-table-head">
                <th scope="col" className="px-6 py-3 font-semibold">N°</th>
                <th scope="col" className="px-6 py-3 font-semibold">Client</th>
                <th scope="col" className="px-6 py-3 font-semibold">Date</th>
                <th scope="col" className="px-6 py-3 font-semibold">Type</th>
                <th scope="col" className="px-6 py-3 font-semibold">Statut</th>
                <th scope="col" className="px-6 py-3 text-right font-semibold">Action</th>
              </tr>
            </thead>
            <tbody role="rowgroup" className="divide-y divide-gray-100">
              {data.latest.length === 0 && (
                <tr role="row">
                  <td role="cell"
                    colSpan={6}
                    className="px-6 py-10 text-center text-gray-500"
                  >
                    Aucun document pour le moment.
                  </td>
                </tr>
              )}

              {data.latest.map((invoice) => (
                <tr role="row"
                  key={invoice.id}
                  className="text-brand-black transition-colors hover:bg-gray-50"
                >
                  <td role="cell" data-label="N°" className="whitespace-nowrap px-6 py-4 font-medium">
                    {invoice.number}
                  </td>
                  <td role="cell" data-label="Client" className="px-6 py-4">{invoice.clientSnapshot.name}</td>
                  <td role="cell" data-label="Date" className="whitespace-nowrap px-6 py-4">
                    {formatDate(invoice.date)}
                  </td>
                  <td role="cell" data-label="Type" className="whitespace-nowrap px-6 py-4">
                    {invoice.documentType === 'proforma' ? 'Proforma' : 'Facture'}
                  </td>
                  <td role="cell" data-label="Statut" className="px-6 py-4">
                    <span
                      className={`inline-block whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${DASHBOARD_STATUS_BADGE_CLASS[invoice.status]}`}
                    >
                      {statusLabel(invoice.status)}
                    </span>
                  </td>
                  <td role="cell" data-label="Action" className="whitespace-nowrap px-6 py-4 text-right">
                  <TableActions>
                    <Link
                      to={`/invoices/${invoice.id}`}
                      title="Voir le document"
                      aria-label={`Voir le document ${invoice.number}`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-gray-500 transition-colors hover:bg-red-50 hover:text-brand-red"
                    >
                      <ArrowRight aria-hidden="true" className="h-4 w-4" />
                    </Link>
                  </TableActions>
                </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="ui-card p-5">
        <h2 className="text-lg font-semibold">Accès rapides</h2>
        <div className="mt-4 divide-y divide-stone-100">
          <Link to="/invoices" className="flex items-center gap-3 rounded-lg px-2 py-3 text-sm font-medium hover:bg-stone-50">
            <FileText size={17} aria-hidden="true" className="text-brand-red" />
            Toutes les factures
            <ArrowRight size={15} aria-hidden="true" className="ml-auto text-stone-500" />
          </Link>
          <Link to="/reminders" className="flex items-center gap-3 rounded-lg px-2 py-3 text-sm font-medium hover:bg-stone-50">
            <Clock size={17} aria-hidden="true" className="text-brand-red" />
            Voir les rappels
            <ArrowRight size={15} aria-hidden="true" className="ml-auto text-stone-500" />
          </Link>
          <button type="button" onClick={() => void handleSync()} disabled={syncing || !online}
            className="flex w-full items-center gap-3 rounded-lg px-2 py-3 text-left text-sm font-medium hover:bg-stone-50 disabled:opacity-50">
            <RefreshCw size={17} aria-hidden="true" className={syncing ? 'animate-spin text-brand-red' : 'text-brand-red'} />
            {syncing ? 'Synchronisation…' : 'Synchroniser'}
          </button>
        </div>
        <p className="mt-4 flex items-center gap-2 text-xs font-medium text-stone-600">
          <span aria-hidden="true" className={`h-2 w-2 rounded-full ${online ? 'bg-emerald-600' : 'bg-amber-600'}`} />
          {online ? 'En ligne' : 'Hors ligne'}
        </p>
      </section>
      </div>

    </div>
  )
}
