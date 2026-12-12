import { useState } from 'react'
import type { ChangeEvent } from 'react'
import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  AlertCircle,
  ArrowRight,
  Clock,
  Download,
  FileText,
  Plus,
  RefreshCw,
  TrendingUp,
  TriangleAlert,
  Upload,
} from 'lucide-react'
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { db } from '../db/db'
import type { Invoice, SyncStatus } from '../db/db'
import { syncPending } from '../lib/sync'
import { createBackup, downloadBackup, restoreBackup } from '../lib/backup'
import {
  dashboardMetrics,
  overdueInvoiceCount,
  revenueByMonth,
} from '../lib/dashboard'
import {
  formatAmount,
  formatCompactAmount,
  formatDate,
} from '../lib/format'
import { statusLabel } from '../lib/invoiceStatus'
import {
  canExportData,
  canResetDatabase,
} from '../lib/permissions'
import { resetDemoDatabase } from '../lib/reset'
import { FALLBACK_ROLE, ROLE_LABELS } from '../lib/roles'
import { showToast } from '../lib/toast'
import { useAuthStore } from '../store/auth'
import { useSyncStatus } from '../hooks/useSyncStatus'

type Message = {
  type: 'success' | 'error'
  text: string
}

const DASHBOARD_STATUS_BADGE_CLASS: Record<Invoice['status'], string> = {
  draft: 'bg-gray-100 text-gray-700',
  sent: 'bg-orange-100 text-orange-700',
  paid: 'bg-green-100 text-green-700',
  partial: 'bg-amber-100 text-amber-800',
  cancelled: 'bg-red-100 text-brand-red',
  converted: 'bg-gray-200 text-gray-700',
  pending_approval: 'bg-violet-100 text-violet-800',
  approved: 'bg-emerald-100 text-emerald-800',
  rejected: 'bg-red-100 text-red-800',
}

function splitDeletable(rows: { id?: string; syncStatus: SyncStatus }[]) {
  const ready: string[] = []
  let pending = 0

  for (const row of rows) {
    if (!row.id) continue
    if (row.syncStatus === 'pending') pending += 1
    else ready.push(row.id)
  }

  return { ready, pending }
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
  const mayExport = canExportData(role)
  const mayReset = canResetDatabase(role)
  const online = useSyncStatus()
  const [message, setMessage] = useState<Message | null>(null)
  const [syncing, setSyncing] = useState(false)

  const data = useLiveQuery(async () => {
    const invoices = await db.invoices.toArray()
    const now = new Date()

    const latest = invoices
      .filter(
        (invoice) => !invoice.deletedAt && invoice.documentType !== 'proforma',
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 5)

    return {
      ...dashboardMetrics(invoices, now),
      revenueSeries: revenueByMonth(invoices, now),
      overdueCount: overdueInvoiceCount(invoices, now),
      latest,
    }
  }, [])

  async function handleExport() {
    if (!mayExport) {
      showToast({ type: 'error', message: 'Action non autorisée' })
      return
    }

    setMessage(null)
    try {
      downloadBackup(await createBackup())
      setMessage({ type: 'success', text: 'Sauvegarde exportée.' })
    } catch (err) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Export impossible.',
      })
    }
  }

  async function handleImport(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    if (!mayExport) {
      showToast({ type: 'error', message: 'Action non autorisée' })
      return
    }

    setMessage(null)
    try {
      const counts = await restoreBackup(await file.text())
      setMessage({
        type: 'success',
        text: `${counts.clients} client(s), ${counts.products} produit(s) et ${counts.invoices} facture(s) importés.`,
      })
    } catch (err) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Import impossible.',
      })
    }
  }

  async function handlePurge() {
    if (!mayExport) {
      showToast({ type: 'error', message: 'Action non autorisée' })
      return
    }

    setMessage(null)
    try {
      const [clientRows, productRows, invoiceRows] = await Promise.all([
        db.clients.where('deletedAt').above('').toArray(),
        db.products.where('deletedAt').above('').toArray(),
        db.invoices.where('deletedAt').above('').toArray(),
      ])

      const clients = splitDeletable(clientRows)
      const products = splitDeletable(productRows)
      const invoices = splitDeletable(invoiceRows)

      const total =
        clients.ready.length + products.ready.length + invoices.ready.length
      const pending = clients.pending + products.pending + invoices.pending

      if (pending > 0) {
        setMessage({
          type: 'error',
          text: `${pending} suppression(s) pas encore synchronisée(s) : lancez « Synchroniser maintenant » avant de purger, sinon la ligne reviendrait au prochain pull.`,
        })
        return
      }

      if (total === 0) {
        setMessage({ type: 'success', text: 'Aucun élément supprimé à purger.' })
        return
      }

      if (
        !window.confirm(
          `Purger définitivement ${total} élément(s) supprimé(s) de cet appareil ? Cette action est irréversible.`,
        )
      ) {
        return
      }

      await db.transaction(
        'rw',
        db.clients,
        db.products,
        db.invoices,
        async () => {
          await db.clients.bulkDelete(clients.ready)
          await db.products.bulkDelete(products.ready)
          await db.invoices.bulkDelete(invoices.ready)
        },
      )

      setMessage({ type: 'success', text: `${total} élément(s) purgé(s).` })
    } catch (err) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Purge impossible.',
      })
    }
  }

  async function handleReset() {
    setMessage(null)

    if (!mayReset) {
      showToast({ type: 'error', message: 'Action non autorisée' })
      return
    }

    if (
      !window.confirm(
        'Réinitialiser la base de démonstration ? Toutes les factures, proformas, clients et produits seront effacés de cet appareil ET de Supabase. Cette action est irréversible.',
      )
    ) {
      return
    }

    try {
      const outcome = await resetDemoDatabase()

      if (!outcome.ok) {
        setMessage({
          type: 'error',
          text: outcome.message ?? 'Réinitialisation impossible.',
        })
        return
      }

      const { invoices, clients, products } = outcome.local
      setMessage({
        type: 'success',
        text: `Base réinitialisée : ${invoices} facture(s)/proforma(s), ${clients} client(s) et ${products} produit(s) supprimés${
          outcome.remoteCleared
            ? ', base Supabase vidée'
            : ' (Supabase non configuré : local uniquement)'
        }.`,
      })
    } catch (err) {
      setMessage({
        type: 'error',
        text:
          err instanceof Error ? err.message : 'Réinitialisation impossible.',
      })
    }
  }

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
    {
      label: 'CA du mois',
      value: formatAmount(data.revenue),
      border: 'border-l-brand-red',
      icon: TrendingUp,
      iconClass: 'bg-red-50 text-brand-red',
    },
    {
      label: 'Impayés',
      value: formatAmount(data.unpaid),
      border: 'border-l-orange-500',
      icon: AlertCircle,
      iconClass: 'bg-orange-50 text-orange-600',
    },
    {
      label: 'Factures en cours',
      value: String(data.openInvoices),
      border: 'border-l-brand-black',
      icon: FileText,
      iconClass: 'bg-gray-100 text-brand-black',
    },
    {
      label: 'Proformas en attente',
      value: String(data.pendingProformas),
      border: 'border-l-gray-600',
      icon: Clock,
      iconClass: 'bg-gray-100 text-gray-600',
    },
  ]

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-brand-black">
            Tableau de bord
          </h1>
          <p className="mt-1 text-gray-500">Bienvenue, {greetingName}</p>
        </div>
        <p className="text-sm text-gray-400 sm:pt-2">{todayLabel()}</p>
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
              {data.overdueCount > 1 ? 's' : ''} impayée
              {data.overdueCount > 1 ? 's' : ''} depuis plus de 30 jours.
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

      <section className="rounded-xl bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-gray-500">
            Actions rapides
          </span>
          <Link
            to="/invoices/new"
            aria-label="Nouvelle facture"
            title="Nouvelle facture"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-gray-500 transition-colors hover:bg-brand-gray hover:text-brand-black"
          >
            <Plus aria-hidden="true" className="h-4 w-4" />
          </Link>
          <Link
            to="/invoices"
            aria-label="Voir toutes les factures"
            title="Voir toutes les factures"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-gray-500 transition-colors hover:bg-brand-gray hover:text-brand-black"
          >
            <FileText aria-hidden="true" className="h-4 w-4" />
          </Link>
          <button
            type="button"
            onClick={() => void handleSync()}
            disabled={syncing || !online}
            aria-label={syncing ? 'Synchronisation en cours' : 'Synchroniser'}
            title={syncing ? 'Synchronisation en cours' : 'Synchroniser'}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-gray-500 transition-colors hover:bg-brand-gray hover:text-brand-black disabled:cursor-not-allowed disabled:opacity-40"
          >
            <RefreshCw
              aria-hidden="true"
              className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`}
            />
          </button>
          <button
            type="button"
            onClick={() => void handleExport()}
            disabled={!mayExport}
            aria-label="Exporter les données"
            title="Exporter les données"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-gray-500 transition-colors hover:bg-brand-gray hover:text-brand-black disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Download aria-hidden="true" className="h-4 w-4" />
          </button>
          <label
            aria-label="Importer"
            title="Importer"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg cursor-pointer text-gray-500 transition-colors hover:bg-brand-gray hover:text-brand-black"
          >
            <Upload aria-hidden="true" className="h-4 w-4" />
            <input
              type="file"
              accept="application/json,.json"
              onChange={(event) => void handleImport(event)}
              className="hidden"
            />
          </label>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => {
          const Icon = card.icon

          return (
            <div
              key={card.label}
              className={`flex items-start justify-between rounded-xl border-l-4 ${card.border} bg-white p-6 shadow-sm`}
            >
              <div className="min-w-0">
                <p className="text-sm text-gray-500">{card.label}</p>
                <p className="mt-2 text-3xl font-bold tracking-tight text-brand-black">
                  {card.value}
                </p>
              </div>
              <span
                className={`ml-4 flex h-12 w-12 shrink-0 items-center justify-center rounded-lg ${card.iconClass}`}
              >
                <Icon aria-hidden="true" className="h-6 w-6" />
              </span>
            </div>
          )
        })}
      </section>

      <section className="rounded-xl bg-white p-6 shadow-sm">
        <div className="mb-6">
          <h2 className="text-lg font-semibold text-brand-black">
            Évolution du chiffre d&apos;affaires{' '}
            <span className="font-normal text-gray-500">
              (6 derniers mois)
            </span>
          </h2>
        </div>

        <div className="h-72 w-full sm:h-80">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={data.revenueSeries}
              margin={{ top: 8, right: 12, bottom: 0, left: -8 }}
            >
              <CartesianGrid
                stroke="#E5E7EB"
                strokeDasharray="3 3"
                vertical={false}
              />
              <XAxis
                dataKey="label"
                axisLine={false}
                tickLine={false}
                tick={{ fill: '#6B7280', fontSize: 12 }}
                dy={8}
              />
              <YAxis
                axisLine={false}
                tickLine={false}
                tick={{ fill: '#6B7280', fontSize: 12 }}
                tickFormatter={formatCompactAmount}
                width={56}
              />
              <Tooltip
                cursor={{ stroke: '#E5E7EB' }}
                contentStyle={{
                  border: '1px solid #E5E7EB',
                  borderRadius: 10,
                  boxShadow: '0 8px 24px rgba(10, 10, 10, 0.08)',
                }}
                labelStyle={{ color: '#0A0A0A', fontWeight: 600 }}
                formatter={(value) => [
                  formatAmount(Number(value)),
                  'Chiffre d’affaires',
                ]}
              />
              <Line
                type="monotone"
                dataKey="revenue"
                stroke="#C8102E"
                strokeWidth={2.5}
                dot={{ r: 4, fill: '#0A0A0A', strokeWidth: 0 }}
                activeDot={{
                  r: 6,
                  fill: '#0A0A0A',
                  stroke: '#C8102E',
                  strokeWidth: 2,
                }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section className="overflow-hidden rounded-xl bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-gray-100 px-6 py-5">
          <h2 className="text-lg font-semibold text-brand-black">
            Dernières factures
          </h2>
          <Link
            to="/invoices"
            className="text-sm font-medium text-brand-red hover:underline"
          >
            Tout voir
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead>
              <tr className="border-b border-gray-100 text-xs uppercase tracking-wide text-gray-400">
                <th className="px-6 py-3 font-semibold">N°</th>
                <th className="px-6 py-3 font-semibold">Client</th>
                <th className="px-6 py-3 font-semibold">Date</th>
                <th className="px-6 py-3 font-semibold">Montant</th>
                <th className="px-6 py-3 font-semibold">Statut</th>
                <th className="px-6 py-3 text-right font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {data.latest.length === 0 && (
                <tr>
                  <td
                    colSpan={6}
                    className="px-6 py-10 text-center text-gray-500"
                  >
                    Aucune facture pour le moment.
                  </td>
                </tr>
              )}

              {data.latest.map((invoice) => (
                <tr
                  key={invoice.id}
                  className="text-brand-black transition-colors hover:bg-gray-50"
                >
                  <td className="whitespace-nowrap px-6 py-4 font-medium">
                    {invoice.number}
                  </td>
                  <td className="px-6 py-4">{invoice.clientSnapshot.name}</td>
                  <td className="whitespace-nowrap px-6 py-4">
                    {formatDate(invoice.date)}
                  </td>
                  <td className="whitespace-nowrap px-6 py-4">
                    {formatAmount(invoice.total)}
                  </td>
                  <td className="px-6 py-4">
                    <span
                      className={`inline-block rounded-full px-2.5 py-1 text-xs font-semibold ${DASHBOARD_STATUS_BADGE_CLASS[invoice.status]}`}
                    >
                      {statusLabel(invoice.status)}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-6 py-4 text-right">
                    <Link
                      to={`/invoices/${invoice.id}`}
                      aria-label={`Voir la facture ${invoice.number}`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-gray-500 transition-colors hover:bg-red-50 hover:text-brand-red"
                    >
                      <ArrowRight aria-hidden="true" className="h-4 w-4" />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {mayExport && (
        <section className="border-t border-gray-200 pt-6">
          <div className="flex flex-col gap-5 xl:flex-row xl:items-start xl:justify-between">
            <div>
              <h2 className="text-sm font-semibold text-brand-black">
                Données
              </h2>
              <p className="mt-1 max-w-xl text-sm text-gray-500">
                Exportez une copie JSON de vos données locales ou restaurez une
                sauvegarde par identifiant.
              </p>
              {message && (
                <p
                  role="status"
                  className={`mt-3 text-sm ${
                    message.type === 'success'
                      ? 'text-green-700'
                      : 'text-brand-red'
                  }`}
                >
                  {message.text}
                </p>
              )}
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => void handleExport()}
                className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-brand-black shadow-sm hover:bg-gray-50"
              >
                <Download aria-hidden="true" className="h-4 w-4" />
                Exporter les données
              </button>

              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-brand-red bg-white px-4 py-2 text-sm font-semibold text-brand-red shadow-sm hover:bg-brand-red hover:text-white">
                <Upload aria-hidden="true" className="h-4 w-4" />
                Importer
                <input
                  type="file"
                  accept="application/json,.json"
                  onChange={(event) => void handleImport(event)}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-gray-100 pt-4 text-xs">
            <button
              type="button"
              onClick={() => void handlePurge()}
              className="font-medium text-gray-500 hover:text-brand-black hover:underline"
            >
              Purger les éléments supprimés
            </button>

            {mayReset && (
              <button
                type="button"
                onClick={() => void handleReset()}
                className="font-medium text-brand-red hover:underline"
              >
                Réinitialiser la base de démonstration
              </button>
            )}
          </div>
        </section>
      )}
    </div>
  )
}
