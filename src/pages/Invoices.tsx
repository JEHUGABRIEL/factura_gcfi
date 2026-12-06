import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import type { Invoice } from '../db/db'
import { formatAmount, formatDate } from '../lib/format'
import {
  INVOICE_STATUSES,
  STATUS_BADGE_CLASS,
  statusLabel,
} from '../lib/invoiceStatus'
import type { InvoiceStatusValue } from '../lib/invoiceStatus'

const inputClass =
  'w-full rounded border border-gray-300 bg-brand-white px-3 py-2 text-sm text-brand-black outline-none focus:border-brand-red'

export default function Invoices() {
  const invoices = useLiveQuery(async () => {
    const rows = await db.invoices.orderBy('date').reverse().toArray()
    return rows.filter((invoice) => !invoice.deletedAt)
  }, [])

  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<InvoiceStatusValue | 'all'>('all')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [error, setError] = useState<string | null>(null)

  async function handleDelete(invoice: Invoice) {
    if (!invoice.id) return
    if (!window.confirm(`Supprimer la facture ${invoice.number} ?`)) return

    try {
      // Suppression douce : la facture reste en local, marquée supprimée,
      // afin que le prochain push l'efface aussi côté Supabase.
      await db.invoices.update(invoice.id, {
        deletedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        syncStatus: 'pending',
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Suppression impossible.')
    }
  }

  const term = search.trim().toLowerCase()
  const visibleInvoices = (invoices ?? []).filter((invoice) => {
    if (status !== 'all' && invoice.status !== status) return false
    if (fromDate && invoice.date < fromDate) return false
    if (toDate && invoice.date > toDate) return false
    if (!term) return true

    return (
      invoice.number.toLowerCase().includes(term) ||
      invoice.clientSnapshot.name.toLowerCase().includes(term)
    )
  })

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold text-brand-black">Factures</h1>
        <Link
          to="/invoices/new"
          className="rounded bg-brand-red px-4 py-2 text-sm font-semibold text-white hover:opacity-90"
        >
          Nouvelle facture
        </Link>
      </div>

      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="min-w-56 flex-1">
          <label
            htmlFor="invoice-search"
            className="mb-1 block text-sm font-medium text-brand-black"
          >
            Recherche
          </label>
          <input
            id="invoice-search"
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Numéro ou nom du client"
            className={inputClass}
          />
        </div>

        <div>
          <label
            htmlFor="invoice-status-filter"
            className="mb-1 block text-sm font-medium text-brand-black"
          >
            Statut
          </label>
          <select
            id="invoice-status-filter"
            value={status}
            onChange={(event) =>
              setStatus(event.target.value as InvoiceStatusValue | 'all')
            }
            className={inputClass}
          >
            <option value="all">Tous les statuts</option>
            {INVOICE_STATUSES.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="invoice-from"
            className="mb-1 block text-sm font-medium text-brand-black"
          >
            Du
          </label>
          <input
            id="invoice-from"
            type="date"
            value={fromDate}
            onChange={(event) => setFromDate(event.target.value)}
            className={inputClass}
          />
        </div>

        <div>
          <label
            htmlFor="invoice-to"
            className="mb-1 block text-sm font-medium text-brand-black"
          >
            Au
          </label>
          <input
            id="invoice-to"
            type="date"
            value={toDate}
            onChange={(event) => setToDate(event.target.value)}
            className={inputClass}
          />
        </div>
      </div>

      {error && <p className="mb-4 text-sm text-brand-red">{error}</p>}

      <div className="overflow-x-auto rounded border border-gray-200 bg-brand-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-brand-gray text-xs uppercase tracking-wide text-brand-black">
            <tr>
              <th className="px-4 py-3 font-semibold">Numéro</th>
              <th className="px-4 py-3 font-semibold">Date</th>
              <th className="px-4 py-3 font-semibold">Client</th>
              <th className="px-4 py-3 font-semibold">Total</th>
              <th className="px-4 py-3 font-semibold">Statut</th>
              <th className="px-4 py-3 text-right font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody>
            {invoices === undefined && (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-gray-500">
                  Chargement…
                </td>
              </tr>
            )}

            {invoices !== undefined && visibleInvoices.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-gray-500">
                  Aucune facture pour le moment.
                </td>
              </tr>
            )}

            {visibleInvoices.map((invoice) => (
              <tr
                key={invoice.id}
                className="border-t border-gray-100 text-brand-black"
              >
                <td className="whitespace-nowrap px-4 py-3 font-medium">
                  {invoice.number}
                </td>
                <td className="whitespace-nowrap px-4 py-3">
                  {formatDate(invoice.date)}
                </td>
                <td className="px-4 py-3">{invoice.clientSnapshot.name}</td>
                <td className="whitespace-nowrap px-4 py-3">
                  {formatAmount(invoice.total)}
                </td>
                <td className="px-4 py-3">
                  <span
                    className={`inline-block rounded px-2 py-1 text-xs font-semibold ${STATUS_BADGE_CLASS[invoice.status]}`}
                  >
                    {statusLabel(invoice.status)}
                  </span>
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-right">
                  <Link
                    to={`/invoices/${invoice.id}`}
                    className="mr-4 font-medium text-brand-black hover:underline"
                  >
                    Voir
                  </Link>
                  <Link
                    to={`/invoices/${invoice.id}/edit`}
                    className="mr-4 font-medium text-brand-black hover:underline"
                  >
                    Modifier
                  </Link>
                  <button
                    type="button"
                    onClick={() => void handleDelete(invoice)}
                    className="font-medium text-brand-red hover:underline"
                  >
                    Supprimer
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
