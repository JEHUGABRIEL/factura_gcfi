import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { pdf } from '@react-pdf/renderer'
import { useLiveQuery } from 'dexie-react-hooks'
import CopyIcon from '../components/CopyIcon'
import ConfirmModal from '../components/ConfirmModal'
import { Eye, Pencil, Trash2 } from 'lucide-react'
import DuplicateInvoiceModal from '../components/DuplicateInvoiceModal'
import { db } from '../db/db'
import type { Invoice } from '../db/db'
import InvoicesPDF from '../pdf/InvoicesPDF'
import {
  bulkCsvFileName,
  bulkPdfFileName,
  invoicesToCsv,
} from '../lib/bulkExport'
import { formatAmount, formatDate } from '../lib/format'
import { logInvoiceAction } from '../lib/history'
import {
  INVOICE_STATUSES,
  STATUS_BADGE_CLASS,
  statusLabel,
} from '../lib/invoiceStatus'
import type { InvoiceStatusValue } from '../lib/invoiceStatus'
import { canDeleteInvoice, canEditInvoice } from '../lib/permissions'
import { FALLBACK_ROLE } from '../lib/roles'
import { showToast } from '../lib/toast'
import { useAuthStore } from '../store/auth'

const inputClass =
  'w-full rounded border border-gray-300 bg-brand-white px-3 py-2 text-sm text-brand-black outline-none focus:border-brand-red'

function hasId(invoice: Invoice): invoice is Invoice & { id: string } {
  return typeof invoice.id === 'string' && invoice.id.length > 0
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

export default function Invoices() {
  const navigate = useNavigate()
  const userProfile = useAuthStore((state) => state.userProfile)
  const role = userProfile?.disabled ? null : (userProfile?.role ?? FALLBACK_ROLE)
  const invoices = useLiveQuery(async () => {
    const rows = await db.invoices.orderBy('date').reverse().toArray()
    return rows.filter((invoice) => !invoice.deletedAt)
  }, [])

  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<InvoiceStatusValue | 'all'>('all')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [duplicateTarget, setDuplicateTarget] = useState<Invoice | null>(null)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set())
  const [exporting, setExporting] = useState<'pdf' | 'print' | null>(null)
  const [deleteConfirm, setDeleteConfirm] = useState<{ open: boolean; invoice: Invoice | null }>({ open: false, invoice: null })

  async function handleDelete(invoice: Invoice) {
    if (!invoice.id) return
    if (!canDeleteInvoice(role)) {
      showToast({ type: 'error', message: 'Action non autorisée' })
      return
    }
    try {
      // Journaliser avant la suppression douce : après l'update, la facture
      // n'est plus visible dans la liste mais reste en base.
      await logInvoiceAction(invoice.id, 'deleted')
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

  // Un brouillon n'a pas encore été émis : il ne peut pas être exporté.
  const selectableInvoices = visibleInvoices
    .filter(hasId)
    .filter((invoice) => invoice.status !== 'draft')

  const selectedInvoices = (invoices ?? [])
    .filter(hasId)
    .filter(
      (invoice) =>
        !invoice.deletedAt &&
        invoice.status !== 'draft' &&
        selectedIds.has(invoice.id),
    )

  const allVisibleSelected =
    selectableInvoices.length > 0 &&
    selectableInvoices.every((invoice) => selectedIds.has(invoice.id))
  const someVisibleSelected = selectableInvoices.some((invoice) =>
    selectedIds.has(invoice.id),
  )

  function toggleInvoice(id: string) {
    setSelectedIds((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function toggleSelectAll() {
    setSelectedIds((current) => {
      const next = new Set(current)
      if (allVisibleSelected) {
        for (const invoice of selectableInvoices) next.delete(invoice.id)
      } else {
        for (const invoice of selectableInvoices) next.add(invoice.id)
      }
      return next
    })
  }

  async function handleExportPdf() {
    if (selectedInvoices.length === 0) return

    setError(null)
    setExporting('pdf')
    try {
      const blob = await pdf(
        <InvoicesPDF invoices={selectedInvoices} />,
      ).toBlob()
      downloadBlob(blob, bulkPdfFileName())
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Génération du PDF impossible.',
      )
    } finally {
      setExporting(null)
    }
  }

  async function handlePrintSelection() {
    if (selectedInvoices.length === 0) return

    setError(null)
    setExporting('print')
    // L'onglet doit être ouvert avant tout await, sinon le geste utilisateur
    // est perdu et Chrome bloque la fenêtre.
    const printWindow = window.open('', '_blank')
    if (printWindow) printWindow.opener = null

    try {
      const blob = await pdf(
        <InvoicesPDF invoices={selectedInvoices} />,
      ).toBlob()
      const url = URL.createObjectURL(blob)

      if (printWindow) {
        printWindow.location.href = url
      } else {
        downloadBlob(blob, bulkPdfFileName())
      }

      // L'onglet a besoin de l'URL le temps du chargement du PDF.
      window.setTimeout(() => URL.revokeObjectURL(url), 60000)
    } catch (err) {
      printWindow?.close()
      setError(
        err instanceof Error ? err.message : 'Génération du PDF impossible.',
      )
    } finally {
      setExporting(null)
    }
  }

  function handleExportCsv() {
    if (selectedInvoices.length === 0) return

    setError(null)
    try {
      const blob = new Blob([invoicesToCsv(selectedInvoices)], {
        type: 'text/csv;charset=utf-8',
      })
      downloadBlob(blob, bulkCsvFileName())
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Génération du CSV impossible.',
      )
    }
  }

  return (
    <div className={selectedInvoices.length > 0 ? 'pb-28' : undefined}>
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

      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <label className="flex items-center gap-2 text-sm font-medium text-brand-black">
          <input
            type="checkbox"
            checked={allVisibleSelected}
            ref={(element) => {
              if (element) {
                element.indeterminate =
                  someVisibleSelected && !allVisibleSelected
              }
            }}
            onChange={toggleSelectAll}
            disabled={selectableInvoices.length === 0}
            className="h-4 w-4 accent-brand-red disabled:opacity-40"
          />
          Sélectionner tout
        </label>

        {visibleInvoices.some((invoice) => invoice.status === 'draft') && (
          <p className="text-xs text-gray-500">
            Les brouillons ne peuvent pas être exportés.
          </p>
        )}
      </div>

      <div className="overflow-x-auto rounded border border-gray-200 bg-brand-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-brand-gray text-xs uppercase tracking-wide text-brand-black">
            <tr>
              <th className="w-10 px-4 py-3">
                <span className="sr-only">Sélection</span>
              </th>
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
                <td colSpan={7} className="px-4 py-6 text-center text-gray-500">
                  Chargement…
                </td>
              </tr>
            )}

            {invoices !== undefined && visibleInvoices.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-6 text-center text-gray-500">
                  Aucune facture pour le moment.
                </td>
              </tr>
            )}

            {visibleInvoices.map((invoice) => {
              const canEdit = canEditInvoice(invoice, role)

              return (
              <tr
                key={invoice.id}
                className={`group border-t border-gray-100 text-brand-black ${
                  canEdit ? '' : 'bg-gray-50/70'
                }`}
              >
                <td className="px-4 py-3">
                  <input
                    type="checkbox"
                    checked={
                      invoice.id ? selectedIds.has(invoice.id) : false
                    }
                    onChange={() => {
                      if (invoice.id) toggleInvoice(invoice.id)
                    }}
                    disabled={!invoice.id || invoice.status === 'draft'}
                    aria-label={`Sélectionner ${invoice.number}`}
                    title={
                      invoice.status === 'draft'
                        ? 'Les brouillons ne peuvent pas être exportés.'
                        : undefined
                    }
                    className="h-4 w-4 accent-brand-red disabled:opacity-40"
                  />
                </td>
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
                  <button
                    type="button"
                    onClick={() => setDuplicateTarget(invoice)}
                    title={`Dupliquer ${invoice.number}`}
                    aria-label={`Dupliquer ${invoice.number}`}
                    className="mr-2 inline-flex h-7 w-7 items-center justify-center rounded align-middle text-gray-500 transition-colors hover:bg-brand-gray hover:text-brand-black"
                  >
                    <CopyIcon />
                  </button>
                  <Link
                    to={`/invoices/${invoice.id}`}
                    aria-label={`Voir ${invoice.number}`}
                    className="mr-2 inline-flex h-7 w-7 items-center justify-center rounded align-middle text-gray-500 opacity-100 transition-opacity hover:bg-brand-gray hover:text-brand-black"
                  >
                    <Eye aria-hidden="true" className="h-4 w-4" />
                  </Link>
                  {canEdit ? (
                    <Link
                      to={`/invoices/${invoice.id}/edit`}
                      aria-label={`Modifier ${invoice.number}`}
                      className="mr-2 inline-flex h-7 w-7 items-center justify-center rounded align-middle text-gray-500 opacity-100 transition-opacity hover:bg-brand-gray hover:text-brand-black"
                    >
                      <Pencil aria-hidden="true" className="h-4 w-4" />
                    </Link>
                  ) : (
                    <span
                      aria-hidden="true"
                      className="mr-2 inline-flex h-7 w-7 items-center justify-center rounded align-middle text-gray-300"
                    >
                      <Pencil aria-hidden="true" className="h-4 w-4" />
                    </span>
                  )}
                  {canDeleteInvoice(role) && (
                    <button
                      type="button"
                      onClick={() => setDeleteConfirm({ open: true, invoice })}
                      aria-label={`Supprimer ${invoice.number}`}
                      className="mr-2 inline-flex h-7 w-7 items-center justify-center rounded align-middle text-brand-red opacity-100 transition-opacity hover:bg-red-100 hover:text-brand-red"
                    >
                      <Trash2 aria-hidden="true" className="h-4 w-4" />
                    </button>
                  )}
                </td>
              </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {selectedInvoices.length > 0 && (
        <div className="fixed bottom-0 left-64 right-0 z-40 border-t-2 border-brand-red bg-brand-white px-6 py-3 shadow-[0_-4px_16px_rgba(0,0,0,0.12)]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-brand-black">
                {selectedInvoices.length} facture(s) sélectionnée(s)
              </p>
              <button
                type="button"
                onClick={() => setSelectedIds(new Set())}
                className="text-xs text-gray-500 hover:text-brand-black hover:underline"
              >
                Tout désélectionner
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void handleExportPdf()}
                disabled={exporting !== null}
                className="rounded bg-brand-red px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
              >
                {exporting === 'pdf'
                  ? 'Génération…'
                  : 'Exporter PDF sélectionnés'}
              </button>

              <button
                type="button"
                onClick={() => void handlePrintSelection()}
                disabled={exporting !== null}
                className="rounded border border-brand-black px-4 py-2 text-sm font-semibold text-brand-black hover:bg-brand-gray disabled:opacity-60"
              >
                {exporting === 'print'
                  ? 'Préparation…'
                  : 'Imprimer la sélection'}
              </button>

              <button
                type="button"
                onClick={handleExportCsv}
                disabled={exporting !== null}
                className="rounded border border-brand-black px-4 py-2 text-sm font-semibold text-brand-black hover:bg-brand-gray disabled:opacity-60"
              >
                Exporter CSV
              </button>
            </div>
          </div>
        </div>
      )}

      {duplicateTarget && (
        <DuplicateInvoiceModal
          invoice={duplicateTarget}
          onClose={() => setDuplicateTarget(null)}
          onDuplicated={(newId) => {
            setDuplicateTarget(null)
            navigate(`/invoices/${newId}/edit`)
          }}
        />
      )}

      {deleteConfirm.open && (
        <ConfirmModal
          open={deleteConfirm.open}
          onClose={() => setDeleteConfirm({ open: false, invoice: null })}
          onConfirm={() => {
            if (deleteConfirm.invoice) {
              handleDelete(deleteConfirm.invoice)
            }
            setDeleteConfirm({ open: false, invoice: null })
          }}
          title={`Supprimer ${deleteConfirm.invoice?.number ?? ''} ?`}
          message="Cette action est irréversible. La facture sera marquée comme supprimée."
        />
      )}
    </div>
  )
}
