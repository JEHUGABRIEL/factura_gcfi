import TableActions from '../components/TableActions'
import { businessId } from '../db/businessIds'
import Pagination from '../components/Pagination'
import { usePagination } from '../hooks/usePagination'
import PageTitle from '../components/PageTitle'
import { Contact as TitleIcon } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { Eye } from 'lucide-react'
import { db } from '../db/db'
import type { Client, Invoice } from '../db/db'
import { clientMetrics } from '../lib/client'
import { formatAmount, formatDate } from '../lib/format'
import { STATUS_BADGE_CLASS, statusLabel } from '../lib/invoiceStatus'

type DocumentFilter = 'all' | 'invoice' | 'proforma' | 'unpaid'

const FILTERS: { value: DocumentFilter; label: string }[] = [
  { value: 'all', label: 'Tous' },
  { value: 'invoice', label: 'Factures' },
  { value: 'proforma', label: 'Proformas' },
  { value: 'unpaid', label: 'Impayés' },
]

function isInvoiceDocument(invoice: Invoice): boolean {
  return invoice.documentType !== 'proforma'
}

function isUnpaid(invoice: Invoice): boolean {
  return (
    isInvoiceDocument(invoice) &&
    (invoice.status === 'sent' || invoice.status === 'partial')
  )
}

function InfoItem({ label, value }: { label: string; value?: string }) {
  return (
    <div>
      <dt className="text-xs font-semibold uppercase tracking-wide text-gray-500">
        {label}
      </dt>
      <dd className="mt-1 break-words text-sm text-brand-black">
        {value?.trim() ? value : '—'}
      </dd>
    </div>
  )
}

export default function ClientDetail() {
  const { id } = useParams<{ id: string }>()

  const data = useLiveQuery(async () => {
    const clientId = await businessId(id ?? '')
    const [client, invoices, payments] = await Promise.all([
      db.clients.get(clientId),
      db.invoices.where('clientId').equals(clientId).toArray(),
      db.payments.toArray(),
    ])

    const active = invoices
      .filter((invoice) => !invoice.deletedAt)
      .sort(
        (a, b) =>
          b.date.localeCompare(a.date) ||
          b.createdAt.localeCompare(a.createdAt),
      )

    const invoiceIds = new Set(active.map(invoice => invoice.id))
    return { client, invoices: active, payments: payments.filter(payment => invoiceIds.has(payment.invoiceId) && !payment.deletedAt) }
  }, [id])

  const [filter, setFilter] = useState<DocumentFilter>('all')

  const visibleInvoices = (data?.invoices ?? []).filter((invoice) => {
    if (filter === 'invoice') return isInvoiceDocument(invoice)
    if (filter === 'proforma') return invoice.documentType === 'proforma'
    if (filter === 'unpaid') return isUnpaid(invoice)
    return true
  })

  const pagination = usePagination(visibleInvoices, filter)

  if (data === undefined) {
    return <p className="text-sm text-gray-500">Chargement…</p>
  }

  if (!data.client || data.client.deletedAt) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-brand-red">Client introuvable.</p>
        <Link
          to="/clients"
          className="text-sm font-medium text-brand-black underline"
        >
          Retour aux clients
        </Link>
      </div>
    )
  }

  const client: Client = data.client
  const metrics = clientMetrics(data.invoices, data.payments)

  const cards = [
    {
      label: 'CA total facturé',
      value: formatAmount(metrics.billed),
      border: 'border-l-green-600',
    },
    {
      label: 'Total payé',
      value: formatAmount(metrics.paid),
      border: 'border-l-blue-600',
    },
    {
      label: 'Solde restant',
      value: formatAmount(metrics.unpaid),
      border: 'border-l-amber-500',
    },
    {
      label: 'Factures',
      value: String(metrics.invoiceCount),
      border: 'border-l-brand-red',
    },
    {
      label: 'Proformas',
      value: String(metrics.proformaCount),
      border: 'border-l-brand-black',
    },
  ]

  return (
    <div>
      <Link
        to="/clients"
        className="text-sm font-medium text-brand-black hover:underline"
      >
        ← Retour aux clients
      </Link>

      <div className="mt-3 mb-6">
        <PageTitle icon={TitleIcon}>{client.name}</PageTitle>
        <p className="mt-1 text-xs text-gray-500">
          Fiche créée le {formatDate(client.createdAt)}
        </p>
      </div>

      <dl className="grid gap-4 ui-card p-4 sm:grid-cols-2 lg:grid-cols-3">
        <InfoItem label="Téléphone" value={client.phone} />
        <InfoItem label="WhatsApp" value={client.whatsappPhone} />
        <InfoItem label="Email" value={client.email} />
        <InfoItem label="Adresse" value={client.address} />
        <InfoItem label="NIF" value={client.nif} />
      </dl>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {cards.map((card) => (
          <div
            key={card.label}
            className={`rounded border border-l-4 border-gray-200 bg-brand-white p-4 ${card.border}`}
          >
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
              {card.label}
            </p>
            <p className="mt-2 text-2xl font-bold text-brand-black">
              {card.value}
            </p>
          </div>
        ))}
      </div>

      <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-brand-black">
          Documents du client
        </h2>

        <div className="flex flex-wrap gap-2">
          {FILTERS.map((item) => (
            <button
              key={item.value}
              type="button"
              onClick={() => setFilter(item.value)}
              className={`rounded px-3 py-1.5 text-sm font-medium transition-colors ${
                filter === item.value
                  ? 'bg-brand-red text-white'
                  : 'border border-gray-300 text-brand-black hover:bg-brand-gray'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-2 overflow-x-auto ui-card">
        <table role="table" className="mobile-card-table w-full text-left text-sm">
          <thead role="rowgroup" className="ui-table-head">
            <tr role="row">
              <th scope="col" className="px-4 py-3 font-semibold">Numéro</th>
              <th scope="col" className="px-4 py-3 font-semibold">Date</th>
              <th scope="col" className="px-4 py-3 font-semibold">Objet</th>
              <th scope="col" className="px-4 py-3 font-semibold">Montant HT</th>
              <th scope="col" className="px-4 py-3 font-semibold">Statut</th>
              <th scope="col" className="px-4 py-3 text-right font-semibold">Action</th>
            </tr>
          </thead>
          <tbody role="rowgroup">
            {visibleInvoices.length === 0 && (
              <tr role="row">
                <td role="cell" colSpan={6} className="px-4 py-6 text-center text-gray-500">
                  Aucun document pour ce client.
                </td>
              </tr>
            )}

            {pagination.items.map((invoice) => (
              <tr role="row"
                key={invoice.id}
                className="border-t border-gray-100 text-brand-black"
              >
                <td role="cell" data-label="Numéro" className="whitespace-nowrap px-4 py-3 font-medium">
                  {invoice.number}
                </td>
                <td role="cell" data-label="Date" className="whitespace-nowrap px-4 py-3">
                  {formatDate(invoice.date)}
                </td>
                <td role="cell" data-label="Objet" className="px-4 py-3">{invoice.objectLabel ?? '—'}</td>
                <td role="cell" data-label="Montant HT" className="whitespace-nowrap px-4 py-3">
                  {formatAmount(invoice.subtotal - invoice.discount)}
                </td>
                <td role="cell" data-label="Statut" className="px-4 py-3">
                  <span
                    className={`inline-block rounded px-2 py-1 text-xs font-semibold ${STATUS_BADGE_CLASS[invoice.status]}`}
                  >
                    {statusLabel(invoice.status)}
                  </span>
                </td>
                <td role="cell" data-label="Action" className="whitespace-nowrap px-4 py-3 text-right">
                  <TableActions>
                    <Link
                      to={`/invoices/${invoice.id}`}
                      aria-label={`Voir la facture ${invoice.number}`}
                      title="Voir"
                      className="inline-flex h-7 w-7 items-center justify-center rounded align-middle text-gray-500 transition-colors hover:bg-brand-gray hover:text-brand-black"
                    >
                      <Eye aria-hidden="true" className="h-4 w-4" />
                    </Link>
                  </TableActions>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pagination {...pagination} />
    </div>
  )
}
