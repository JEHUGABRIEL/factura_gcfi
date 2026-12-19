import PageTitle from '../components/PageTitle'
import { History as TitleIcon } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import type { Invoice, InvoiceHistory, InvoiceHistoryAction } from '../db/db'
import { formatDateTime } from '../lib/format'
import { ACTION_LABELS, describeChanges } from '../lib/historyDisplay'
import { useConfirmation } from '../hooks/useConfirmation'
import { useAuthStore } from '../store/auth'
import { showToast } from '../lib/toast'

const PAGE_SIZE = 50
const currentJournalTimestamp = () => Date.now()

const inputClass =
  'w-full rounded border border-gray-300 bg-brand-white px-3 py-2 text-sm text-brand-black outline-none focus:border-brand-red'

type Period = 'all' | 'today' | '7days' | 'month' | 'custom'

type Filters = {
  period: Period
  action: InvoiceHistoryAction | 'all'
  user: string
  search: string
  fromDate: string
  toDate: string
}

const PERIODS: { value: Period; label: string }[] = [
  { value: 'all', label: 'Toutes les périodes' },
  { value: 'today', label: "Aujourd'hui" },
  { value: '7days', label: '7 derniers jours' },
  { value: 'month', label: 'Ce mois' },
  { value: 'custom', label: 'Période personnalisée' },
]

const ACTION_OPTIONS: { value: InvoiceHistoryAction | 'all'; label: string }[] =
  [
    { value: 'all', label: 'Toutes les actions' },
    { value: 'created', label: 'Créations' },
    { value: 'updated', label: 'Modifications' },
    { value: 'status_changed', label: 'Changements de statut' },
    { value: 'converted', label: 'Conversions' },
    { value: 'duplicated', label: 'Duplications' },
    { value: 'deleted', label: 'Suppressions' },
  ]

function startOfDay(date: Date): Date {
  const copy = new Date(date)
  copy.setHours(0, 0, 0, 0)
  return copy
}

function userKey(entry: InvoiceHistory): string {
  return entry.userId ?? entry.userEmail ?? 'unknown'
}

function userLabel(entry: InvoiceHistory): string {
  return entry.userEmail ?? 'Utilisateur inconnu'
}

export default function ActivityLog() {
  const userId = useAuthStore(state => state.session?.user.id)
  const resetKey = `factura:journal-depuis:${userId ?? ''}`
  const [since, setSince] = useState(() => {
    try { return Number(window.localStorage.getItem(resetKey)) || 0 }
    catch { return 0 }
  })
  const { confirm, confirmationModal } = useConfirmation()

  function updateJournalStart(value: number) {
    try {
      if (value) window.localStorage.setItem(resetKey, String(value))
      else window.localStorage.removeItem(resetKey)
      setSince(value)
      setPage(1)
    } catch {
      showToast({ type: 'error', message: 'Impossible d’enregistrer la préférence du journal.' })
    }
  }

  async function resetJournalView() {
    if (await confirm({
      title: 'Réinitialiser la vue du journal',
      message: 'Les actions déjà enregistrées seront masquées pour votre compte sur ce navigateur. Vous pourrez réafficher l’historique complet à tout moment.',
      confirmLabel: 'Réinitialiser la vue',
      variant: 'warning',
    })) updateJournalStart(currentJournalTimestamp())
  }

  const data = useLiveQuery(async () => {
    const [entries, invoices] = await Promise.all([
      db.invoice_history.toArray(),
      db.invoices.toArray(),
    ])

    // La plus récente en tête : un journal se lit du dernier événement.
    entries.sort(
      (a, b) =>
        b.timestamp.localeCompare(a.timestamp) || (b.id ?? 0) - (a.id ?? 0),
    )

    const invoiceById = new Map<string, Invoice>()
    for (const invoice of invoices) {
      if (invoice.id) invoiceById.set(invoice.id, invoice)
    }

    return { entries, invoiceById }
  }, [])

  const [filters, setFilters] = useState<Filters>({
    period: 'all',
    action: 'all',
    user: 'all',
    search: '',
    fromDate: '',
    toDate: '',
  })
  const [page, setPage] = useState(1)

  const { period, action, user, search, fromDate, toDate } = filters

  // Tout changement de filtre ramène à la première page : sinon on
  // resterait sur une page vide après avoir restreint les résultats.
  function updateFilter<K extends keyof Filters>(key: K, value: Filters[K]) {
    setFilters((current) => ({ ...current, [key]: value }))
    setPage(1)
  }

  const users = useMemo(() => {
    const map = new Map<string, string>()
    for (const entry of data?.entries ?? []) {
      const key = userKey(entry)
      if (!map.has(key)) map.set(key, userLabel(entry))
    }
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1]))
  }, [data])

  const filtered = useMemo(() => {
    const entries = data?.entries ?? []
    const now = new Date()

    let start: number | undefined
    let end: number | undefined

    if (period === 'today') {
      start = startOfDay(now).getTime()
    } else if (period === '7days') {
      const sixDaysAgo = new Date(now)
      sixDaysAgo.setDate(sixDaysAgo.getDate() - 6)
      start = startOfDay(sixDaysAgo).getTime()
    } else if (period === 'month') {
      start = new Date(now.getFullYear(), now.getMonth(), 1).getTime()
    } else if (period === 'custom') {
      if (fromDate) start = new Date(`${fromDate}T00:00:00`).getTime()
      if (toDate) end = new Date(`${toDate}T23:59:59.999`).getTime()
    }

    const term = search.trim().toLowerCase()

    return entries.filter((entry) => {
      const time = new Date(entry.timestamp).getTime()
      if (time < since) return false
      if (start !== undefined && time < start) return false
      if (end !== undefined && time > end) return false
      if (action !== 'all' && entry.action !== action) return false
      if (user !== 'all' && userKey(entry) !== user) return false

      if (term) {
        const invoice = data?.invoiceById.get(entry.invoiceId)
        const haystack =
          `${invoice?.number ?? ''} ${invoice?.clientSnapshot.name ?? ''}`.toLowerCase()
        if (!haystack.includes(term)) return false
      }

      return true
    })
  }, [data, period, action, user, search, fromDate, toDate, since])

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const currentPage = Math.min(page, totalPages)
  const pageItems = filtered.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  )

  function openInvoice(invoiceId: string) {
    window.open(`/invoices/${invoiceId}`, '_blank', 'noopener,noreferrer')
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div>
        <PageTitle icon={TitleIcon}>
          Journal d&apos;activité
        </PageTitle>
        <p className="mt-1 text-sm text-gray-500">
          Retrouvez toutes les actions effectuées sur les factures et proformas.
        </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {since > 0 && <button type="button" className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm" onClick={() => updateJournalStart(0)}>Réafficher tout l’historique</button>}
          <button type="button" className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm" onClick={() => void resetJournalView()}>Réinitialiser la vue</button>
        </div>
      </div>
      {confirmationModal}

      <div className="mb-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        <div>
          <label
            htmlFor="activity-period"
            className="mb-1 block text-sm font-medium text-brand-black"
          >
            Période
          </label>
          <select
            id="activity-period"
            value={period}
            onChange={(event) =>
              updateFilter('period', event.target.value as Period)
            }
            className={inputClass}
          >
            {PERIODS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="activity-action"
            className="mb-1 block text-sm font-medium text-brand-black"
          >
            Action
          </label>
          <select
            id="activity-action"
            value={action}
            onChange={(event) =>
              updateFilter(
                'action',
                event.target.value as InvoiceHistoryAction | 'all',
              )
            }
            className={inputClass}
          >
            {ACTION_OPTIONS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="activity-user"
            className="mb-1 block text-sm font-medium text-brand-black"
          >
            Utilisateur
          </label>
          <select
            id="activity-user"
            value={user}
            onChange={(event) => updateFilter('user', event.target.value)}
            className={inputClass}
          >
            <option value="all">Tous les utilisateurs</option>
            {users.map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </div>

        {period === 'custom' && (
          <>
            <div>
              <label
                htmlFor="activity-from"
                className="mb-1 block text-sm font-medium text-brand-black"
              >
                Du
              </label>
              <input
                id="activity-from"
                type="date"
                value={fromDate}
                onChange={(event) =>
                  updateFilter('fromDate', event.target.value)
                }
                className={inputClass}
              />
            </div>
            <div>
              <label
                htmlFor="activity-to"
                className="mb-1 block text-sm font-medium text-brand-black"
              >
                Au
              </label>
              <input
                id="activity-to"
                type="date"
                value={toDate}
                onChange={(event) =>
                  updateFilter('toDate', event.target.value)
                }
                className={inputClass}
              />
            </div>
          </>
        )}

        <div className={period === 'custom' ? 'lg:col-span-5' : 'lg:col-span-2'}>
          <label
            htmlFor="activity-search"
            className="mb-1 block text-sm font-medium text-brand-black"
          >
            Recherche
          </label>
          <input
            id="activity-search"
            type="search"
            value={search}
            onChange={(event) =>
              updateFilter('search', event.target.value)
            }
            placeholder="Numéro de facture ou nom du client"
            className={inputClass}
          />
        </div>
      </div>

      <div className="overflow-x-auto ui-card">
        <table role="table" className="mobile-card-table activity-table w-full text-left text-sm">
          <thead role="rowgroup" className="ui-table-head">
            <tr role="row">
              <th scope="col" className="px-4 py-3 font-semibold">Date/heure</th>
              <th scope="col" className="px-4 py-3 font-semibold">Utilisateur</th>
              <th scope="col" className="px-4 py-3 font-semibold">Facture</th>
              <th scope="col" className="px-4 py-3 font-semibold">Action</th>
              <th scope="col" className="px-4 py-3 font-semibold">Détails</th>
            </tr>
          </thead>
          <tbody role="rowgroup">
            {data === undefined && (
              <tr role="row">
                <td role="cell" colSpan={5} className="px-4 py-6 text-center text-gray-500">
                  Chargement…
                </td>
              </tr>
            )}

            {data !== undefined && pageItems.length === 0 && (
              <tr role="row">
                <td role="cell" colSpan={5} className="px-4 py-6 text-center text-gray-500">
                  Aucune action ne correspond aux filtres.
                </td>
              </tr>
            )}

            {pageItems.map((entry) => {
              const invoice = data?.invoiceById.get(entry.invoiceId)
              const details =
                data === undefined
                  ? '—'
                  : describeChanges(entry, data.invoiceById)

              return (
                <tr role="row"
                  key={entry.id}
                  onClick={() => openInvoice(entry.invoiceId)}
                  className="cursor-pointer border-t border-gray-100 text-brand-black hover:bg-brand-gray/60"
                >
                  <td role="cell" data-label="Date et heure" className="whitespace-nowrap px-4 py-3">
                    {formatDateTime(entry.timestamp)}
                  </td>
                  <td role="cell" data-label="Utilisateur" className="px-4 py-3 [overflow-wrap:anywhere]">
                    {entry.userEmail ?? 'Utilisateur inconnu'}
                  </td>
                  <td role="cell" data-label="Facture" className="whitespace-nowrap px-4 py-3">
                    <a
                      href={`/invoices/${entry.invoiceId}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(event) => event.stopPropagation()}
                      className="font-medium text-brand-black underline-offset-2 hover:underline"
                    >
                      {invoice?.number ?? '—'}
                    </a>
                  </td>
                  <td role="cell" data-label="Action" className="whitespace-nowrap px-4 py-3">
                    {ACTION_LABELS[entry.action]}
                  </td>
                  <td role="cell" data-label="Détails"
                    className="px-4 py-3 text-gray-600 [overflow-wrap:anywhere]"
                    title={details}
                  >
                    {details}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-gray-500">
          {filtered.length} action(s) — page {currentPage} / {totalPages}
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setPage(Math.max(1, currentPage - 1))}
            disabled={currentPage <= 1}
            className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm font-medium text-brand-black hover:bg-brand-gray disabled:cursor-not-allowed disabled:opacity-40"
          >
            Précédent
          </button>
          <button
            type="button"
            onClick={() => setPage(Math.min(totalPages, currentPage + 1))}
            disabled={currentPage >= totalPages}
            className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm font-medium text-brand-black hover:bg-brand-gray disabled:cursor-not-allowed disabled:opacity-40"
          >
            Suivant
          </button>
        </div>
      </div>
    </div>
  )
}
