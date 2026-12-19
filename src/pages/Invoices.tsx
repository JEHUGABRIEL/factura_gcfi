import TableActions from '../components/TableActions'
import PageTitle from '../components/PageTitle'
import { FileText as TitleIcon } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import CopyIcon from '../components/CopyIcon'
import ConfirmModal from '../components/ConfirmModal'
import { Download, Eye, Pencil, Plus, Printer, Share2, Trash2 } from 'lucide-react'
import DuplicateInvoiceModal from '../components/DuplicateInvoiceModal'
import InvoiceShareDialog from '../components/InvoiceShareDialog'
import { db } from '../db/db'
import type { Invoice } from '../db/db'
import { selectedPdfBlob } from '../pdf/exportPdf'
import {
  bulkCsvFileName,
  bulkPdfFileName,
  exportDateStamp,
  invoicesToCsv,
} from '../lib/bulkExport'
import { formatAmount, formatDate } from '../lib/format'
import { logInvoiceAction } from '../lib/history'
import {
  INVOICE_STATUSES,
  WORKFLOW_STATUSES,
  needsSignedPdf,
  STATUS_BADGE_CLASS,
  statusLabel,
} from '../lib/invoiceStatus'
import { reportInvoiceDeletion } from '../lib/securityAlerts'
import { canDeleteDocument, canDownloadSignedPdf, canDuplicateInvoice, canEditInvoice } from '../lib/permissions'
import { FALLBACK_ROLE } from '../lib/roles'
import { showToast } from '../lib/toast'
import { useAuthStore } from '../store/auth'

const PAGE_SIZE = 20

const inputClass =
  'h-11 min-w-0 w-full rounded-lg border border-gray-300 bg-brand-white px-3 text-sm text-brand-black outline-none focus:border-brand-red'

const listActionClass =
  'inline-flex min-h-11 items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-gray-300 bg-brand-white px-3 text-sm font-medium hover:bg-brand-gray disabled:opacity-50'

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
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

export default function Invoices() {
  const navigate = useNavigate()
  const userProfile = useAuthStore((state) => state.userProfile)
  const role = userProfile?.disabled ? null : (userProfile?.role ?? FALLBACK_ROLE)
  const invoices = useLiveQuery(async () => {
    const rows = await db.invoices.orderBy('date').reverse().toArray()
    return rows.filter((invoice) => !invoice.deletedAt || invoice.syncConflict)
  }, [])
  const paymentTotals = useLiveQuery(async () => {
    const payments = (await db.payments.toArray()).filter(p => !p.deletedAt)
    return new Map(payments.reduce((map,p) => map.set(p.invoiceId,(map.get(p.invoiceId) ?? 0)+p.amount),new Map<string,number>()))
  }, [])

  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<Invoice['status'] | 'all' | 'unpaid'>('all')
  const [documentType, setDocumentType] = useState<Invoice['documentType'] | 'all'>('all')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [page, setPage] = useState(1)
  const [duplicateTarget, setDuplicateTarget] = useState<Invoice | null>(null)
  const [shareInvoiceId, setShareInvoiceId] = useState<string | null>(null)
  const shareInvoice = shareInvoiceId ? invoices?.find(invoice => invoice.id === shareInvoiceId) : undefined
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set())
  const [exporting, setExporting] = useState<'pdf' | 'print' | null>(null)
  const [exportingList, setExportingList] = useState(false)
  const [deleteConfirm, setDeleteConfirm] = useState<{ open: boolean; invoice: Invoice | null }>({ open: false, invoice: null })

  async function handleDelete(invoice: Invoice) {
    if (!invoice.id) return
    if (!canDeleteDocument(invoice, role)) {
      showToast({ type: 'error', message: 'Action non autorisée' })
      return
    }
    try {
      const id = invoice.id
      await db.transaction('rw', db.invoices, async () => {
        const current = await db.invoices.get(id)
        if (!current || !canDeleteDocument(current, role)) throw new Error('Document verrouillé.')
        const now = new Date().toISOString()
        await db.invoices.update(id, { deletedAt: now, updatedAt: now, syncStatus: 'pending' })
      })
      await logInvoiceAction(id, 'deleted')
      reportInvoiceDeletion(invoice)
    } catch (err) {
      showToast({
        type: 'error',
        message: err instanceof Error ? err.message : 'Suppression impossible.',
      })
    }
  }

  const term = search.trim().toLowerCase()
  const visibleInvoices = (invoices ?? []).filter((invoice) => {
    if (documentType !== 'all' && (invoice.documentType ?? 'invoice') !== documentType) return false
    if (status === 'unpaid') {
      const paid = paymentTotals?.get(invoice.id ?? '') ?? 0
      if ((invoice.documentType ?? 'invoice') !== 'invoice' ||
          !['approved', 'sent', 'partial'].includes(invoice.status) || invoice.total <= paid) return false
    } else if (status !== 'all' && invoice.status !== status) return false
    if (fromDate && invoice.date.slice(0, 10) < fromDate) return false
    if (toDate && invoice.date.slice(0, 10) > toDate) return false
    if (!term) return true

    return (
      invoice.number.toLowerCase().includes(term) ||
      invoice.clientSnapshot.name.toLowerCase().includes(term)
    )
  })

  const totalPages = Math.max(1, Math.ceil(visibleInvoices.length / PAGE_SIZE))
  const currentPage = Math.min(page, totalPages)
  const pageInvoices = visibleInvoices.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  )

  const selectableInvoices = pageInvoices.filter(hasId)

  const selectedInvoices = (invoices ?? [])
    .filter(hasId)
    .filter(
      (invoice) =>
        !invoice.deletedAt &&
        selectedIds.has(invoice.id),
    )

  const signedPdfRestricted = !canDownloadSignedPdf(role) &&
    selectedInvoices.some(invoice => needsSignedPdf(invoice.status))
  const filteredExportRows = visibleInvoices.filter(invoice => !invoice.deletedAt)
  const allExportRows = (invoices ?? []).filter(invoice => !invoice.deletedAt)
  const mayPrintAll = role === 'admin' || role === 'superadmin'
  const filterDescription = [
    documentType !== 'all' && (documentType === 'proforma' ? 'Type : proformas' : 'Type : factures'),
    status !== 'all' && `Statut : ${status === 'unpaid' ? 'Impayées' : statusLabel(status)}`,
    fromDate && `Du ${formatDate(fromDate)}`,
    toDate && `Au ${formatDate(toDate)}`,
    term && `Recherche : « ${search.trim()} »`,
  ].filter(Boolean).join(' · ')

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

    setExporting('pdf')
    try {
      const blob = await selectedPdfBlob(selectedInvoices)
      downloadBlob(blob, bulkPdfFileName())
    } catch (err) {
      showToast({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'Génération du PDF impossible.',
      })
    } finally {
      setExporting(null)
    }
  }

  async function handlePrintSelection() {
    if (selectedInvoices.length === 0) return

    setExporting('print')
    // L'onglet doit être ouvert avant tout await, sinon le geste utilisateur
    // est perdu et Chrome bloque la fenêtre.
    const printWindow = window.open('', '_blank')
    if (printWindow) printWindow.opener = null

    try {
      const blob = await selectedPdfBlob(selectedInvoices)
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
      showToast({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'Génération du PDF impossible.',
      })
    } finally {
      setExporting(null)
    }
  }

  function handleExportCsv() {
    if (filteredExportRows.length === 0) return

    try {
      const blob = new Blob([invoicesToCsv(filteredExportRows)], {
        type: 'text/csv;charset=utf-8',
      })
      downloadBlob(blob, bulkCsvFileName())
    } catch (err) {
      showToast({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'Génération du CSV impossible.',
      })
    }
  }

  async function handleListPdf(print: boolean, all = false) {
    if (!role || (all && !mayPrintAll)) return
    const rows = all ? allExportRows : filteredExportRows
    if (!rows.length) return

    const printWindow = print ? window.open('', '_blank') : null
    if (printWindow) printWindow.opener = null
    setExportingList(true)
    try {
      const { invoicesListPdf } = await import('../pdf/InvoicesListPDF')
      const blob = await invoicesListPdf(rows, paymentTotals ?? new Map(), all ? '' : filterDescription)
      if (printWindow) {
        const url = URL.createObjectURL(blob)
        printWindow.location.href = url
        window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
      } else {
        downloadBlob(blob, `GCFI-liste-factures-${exportDateStamp()}.pdf`)
      }
    } catch (error) {
      printWindow?.close()
      showToast({ type: 'error', message: error instanceof Error ? error.message : 'Génération de la liste impossible.' })
    } finally {
      setExportingList(false)
    }
  }

  return (
    <div className={selectedInvoices.length > 0 ? 'pb-28' : undefined}>
      <header className="mb-4">
        <PageTitle icon={TitleIcon}>Factures</PageTitle>
      </header>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <input id="invoice-search" type="search" value={search}
          onChange={event => { setSearch(event.target.value); setPage(1) }}
          aria-label="Rechercher une facture par numéro ou client"
          placeholder="Numéro ou nom du client" className={`${inputClass} flex-1 basis-full sm:basis-64`} />
        <Link to="/invoices/new" className="list-create shrink-0">
          <Plus aria-hidden="true" className="h-4 w-4 shrink-0" />
          Nouvelle facture
        </Link>
        <div className="flex w-full flex-wrap items-center gap-2 lg:w-auto">
          <details className="relative">
            <summary className={`${listActionClass} cursor-pointer list-none`}>
              <Printer size={16} aria-hidden="true" /> Imprimer la liste
            </summary>
            <div className="absolute left-0 z-20 mt-1 w-56 rounded-lg border border-gray-200 bg-brand-white p-1 shadow-lg">
              <button type="button" className="block w-full rounded px-3 py-2 text-left text-sm hover:bg-brand-gray disabled:opacity-50"
                disabled={!role || !paymentTotals || exportingList || !filteredExportRows.length}
                onClick={event => { event.currentTarget.closest('details')?.removeAttribute('open'); void handleListPdf(true) }}>
                Imprimer la liste filtrée
              </button>
              {mayPrintAll && <button type="button" className="block w-full rounded px-3 py-2 text-left text-sm hover:bg-brand-gray disabled:opacity-50"
                disabled={!paymentTotals || exportingList || !allExportRows.length}
                onClick={event => { event.currentTarget.closest('details')?.removeAttribute('open'); void handleListPdf(true, true) }}>
                Imprimer toute la liste
              </button>}
            </div>
          </details>
          <button type="button" className={listActionClass}
            disabled={!role || !paymentTotals || exportingList || !filteredExportRows.length} onClick={() => void handleListPdf(false)}>
            <Download size={16} aria-hidden="true" /> Télécharger PDF
          </button>
          <button type="button" className={listActionClass}
            disabled={!role || !filteredExportRows.length || (status === 'unpaid' && !paymentTotals)} onClick={handleExportCsv}>
            Exporter CSV
          </button>
        </div>
      </div>

      <div className="ui-card mb-2 grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] items-end gap-3 p-3">
        <div>
          <label htmlFor="invoice-type-filter" className="mb-1 block text-sm font-medium text-brand-black">Type de document</label>
          <select id="invoice-type-filter" className={inputClass} value={documentType}
            onChange={event => {
              const type = event.target.value
              setDocumentType(type === 'invoice' || type === 'proforma' ? type : 'all')
              setPage(1)
            }}>
            <option value="all">Tous les types</option>
            <option value="invoice">Factures</option>
            <option value="proforma">Proformas</option>
          </select>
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
            onChange={(event) => {
              setStatus(event.target.value as typeof status)
              setPage(1)
            }}
            className={inputClass}
          >
            <option value="all">Tous les statuts</option>
            <option value="unpaid">Impayées</option>
            {[...INVOICE_STATUSES, ...WORKFLOW_STATUSES].map((item) => (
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
            onChange={(event) => {
              setFromDate(event.target.value)
              setPage(1)
            }}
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
            onChange={(event) => {
              setToDate(event.target.value)
              setPage(1)
            }}
            className={inputClass}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-t-2xl border border-b-0 border-stone-200 bg-[#fffefc] px-3 py-2">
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
          Sélectionner cette page
        </label>

        {visibleInvoices.some((invoice) => invoice.status === 'draft') && (
          <p className="text-xs text-gray-500">
            Les brouillons portent le filigrane « BROUILLON » dans le PDF.
          </p>
        )}
      </div>

      <div className="overflow-x-auto rounded-b-2xl border border-stone-200 bg-[#fffefc] shadow-sm">
        <table role="table" className="mobile-card-table invoice-list-table w-full text-left text-sm">
          <thead role="rowgroup" className="ui-table-head">
            <tr role="row">
              <th scope="col" className="w-10 px-4 py-3">
                <span className="sr-only">Sélection</span>
              </th>
              <th scope="col" className="px-4 py-3 font-semibold">Numéro</th>
              <th scope="col" className="px-4 py-3 font-semibold">Date</th>
              <th scope="col" className="invoice-due-heading whitespace-nowrap px-4 py-3 font-semibold">Échéance</th>
              <th scope="col" className="px-4 py-3 font-semibold">Client</th>
              <th scope="col" className="px-4 py-3 font-semibold">Total</th><th scope="col" className="px-4 py-3 font-semibold">Payé</th><th scope="col" className="px-4 py-3 font-semibold">Solde</th>
              <th scope="col" className="px-4 py-3 font-semibold">Statut</th>
              <th scope="col" className="px-4 py-3 text-right font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody role="rowgroup">
            {invoices === undefined && (
              <tr role="row">
                <td role="cell" colSpan={10} className="px-4 py-6 text-center text-gray-500">
                  Chargement…
                </td>
              </tr>
            )}

            {invoices !== undefined && visibleInvoices.length === 0 && (
              <tr role="row">
                <td role="cell" colSpan={10} className="px-4 py-6 text-center text-gray-500">
                  Aucune facture pour le moment.
                </td>
              </tr>
            )}

            {pageInvoices.map((invoice) => {
              const canEdit = canEditInvoice(invoice, role)

              return (
              <tr role="row"
                key={invoice.id}
                className={`group border-t border-gray-100 text-brand-black ${
                  canEdit ? '' : 'bg-gray-50/70'
                }`}
              >
                <td role="cell" data-label="Sélection" className="px-4 py-3">
                  <input
                    type="checkbox"
                    checked={
                      invoice.id ? selectedIds.has(invoice.id) : false
                    }
                    onChange={() => {
                      if (invoice.id) toggleInvoice(invoice.id)
                    }}
                    disabled={!invoice.id}
                    aria-label={`Sélectionner ${invoice.number}`}
                    className="h-4 w-4 accent-brand-red disabled:opacity-40"
                  />
                </td>
                <td role="cell" data-label="Numéro" className="whitespace-nowrap px-4 py-3 font-medium">
                  {invoice.syncConflict ? (
                    <Link to={`/invoices/${invoice.id}`} className="text-amber-900 underline underline-offset-2" title="Résoudre le conflit de synchronisation">
                      {invoice.number}
                    </Link>
                  ) : invoice.number}
                </td>
                <td role="cell" data-label="Date" className="whitespace-nowrap px-4 py-3">
                  {formatDate(invoice.date)}
                </td>
                <td role="cell" data-label="Échéance" className="px-4 py-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="whitespace-nowrap">{formatDate(invoice.dueDate)}</span>
                    {invoice.remindersEnabled && <span className="whitespace-nowrap rounded bg-green-100 px-2 py-1 text-xs text-green-800">Rappel actif</span>}
                  </div>
                </td>
                <td role="cell" data-label="Client" className="px-4 py-3">{invoice.clientSnapshot.name}</td>
                <td role="cell" data-label="Total" className="whitespace-nowrap px-4 py-3">
                  {formatAmount(invoice.total)}
                </td>
                <td role="cell" data-label="Payé" className="whitespace-nowrap px-4 py-3">{formatAmount(paymentTotals?.get(invoice.id ?? '') ?? 0)}</td>
                <td role="cell" data-label="Solde" className="whitespace-nowrap px-4 py-3">{formatAmount(invoice.total - (paymentTotals?.get(invoice.id ?? '') ?? 0))}</td>
                <td role="cell" data-label="Statut" className="px-4 py-3">
                  <span
                    className={`inline-block whitespace-nowrap rounded px-2 py-1 text-xs font-semibold ${STATUS_BADGE_CLASS[invoice.status]}`}
                  >
                    {statusLabel(invoice.status)}
                  </span>
                </td>
                <td role="cell" data-label="Actions" className="whitespace-nowrap px-4 py-3 text-right">
                  <TableActions>
                    {invoice.id && (
                      <button
                        type="button"
                        onClick={() => setShareInvoiceId(invoice.id ?? null)}
                        title={`Partager ${invoice.number} au client`}
                        aria-label={`Partager ${invoice.number} au client`}
                        className="mr-2 inline-flex h-7 w-7 items-center justify-center rounded align-middle text-[#234536] hover:bg-[#e8efe9]"
                      >
                        <Share2 aria-hidden="true" className="h-4 w-4" />
                      </button>
                    )}
                    {canDuplicateInvoice(invoice) && <button
                      type="button"
                      onClick={() => setDuplicateTarget(invoice)}
                      title={`Dupliquer ${invoice.number}`}
                      aria-label={`Dupliquer ${invoice.number}`}
                      className="mr-2 inline-flex h-7 w-7 items-center justify-center rounded align-middle text-gray-500 transition-colors hover:bg-brand-gray hover:text-brand-black"
                    >
                      <CopyIcon />
                    </button>}
                    <Link
                      to={`/invoices/${invoice.id}`}
                      title="Voir"
                      aria-label={`Voir ${invoice.number}`}
                      className="mr-2 inline-flex h-7 w-7 items-center justify-center rounded align-middle text-gray-500 opacity-100 transition-opacity hover:bg-brand-gray hover:text-brand-black"
                    >
                      <Eye aria-hidden="true" className="h-4 w-4" />
                    </Link>
                    {canEdit ? (
                      <Link
                        to={`/invoices/${invoice.id}/edit`}
                        title="Modifier"
                        aria-label={`Modifier ${invoice.number}`}
                        className="mr-2 inline-flex h-7 w-7 items-center justify-center rounded align-middle text-gray-500 opacity-100 transition-opacity hover:bg-brand-gray hover:text-brand-black"
                      >
                        <Pencil aria-hidden="true" className="h-4 w-4" />
                      </Link>
                    ) : null}
                    {canDeleteDocument(invoice, role) && (
                      <button
                        type="button"
                        onClick={() => setDeleteConfirm({ open: true, invoice })}
                        title="Supprimer"
                        aria-label={`Supprimer ${invoice.number}`}
                        className="mr-2 inline-flex h-7 w-7 items-center justify-center rounded align-middle text-brand-red opacity-100 transition-opacity hover:bg-red-100 hover:text-brand-red"
                      >
                        <Trash2 aria-hidden="true" className="h-4 w-4" />
                      </button>
                    )}
                  </TableActions>
                </td>
              </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {shareInvoice && (
        <InvoiceShareDialog invoice={shareInvoice} role={role} onClose={() => setShareInvoiceId(null)} />
      )}

        <nav aria-label="Pagination des factures" className="flex items-center justify-center gap-4">
          <button type="button" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}
            className="rounded border px-3 py-2 text-sm disabled:opacity-40">Précédente</button>
          <span aria-live="polite" className="text-sm">Page {currentPage} sur {totalPages}</span>
          <button type="button" disabled={currentPage === totalPages} onClick={() => setPage(currentPage + 1)}
            className="rounded border px-3 py-2 text-sm disabled:opacity-40">Suivante</button>
        </nav>

      {selectedInvoices.length > 0 && (
        <div className="fixed bottom-0 left-0 right-0 lg:left-64 z-40 border-t-2 border-brand-red bg-brand-white px-6 py-3 shadow-[0_-4px_16px_rgba(0,0,0,0.12)]">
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
                disabled={exporting !== null || signedPdfRestricted}
                title={signedPdfRestricted ? 'PDF signé réservé aux administrateurs.' : undefined}
                className="rounded-lg bg-brand-red px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
              >
                {exporting === 'pdf'
                  ? 'Génération…'
                  : 'Exporter PDF sélectionnés'}
              </button>

              <button
                type="button"
                onClick={() => void handlePrintSelection()}
                disabled={exporting !== null || signedPdfRestricted}
                title={signedPdfRestricted ? 'PDF signé réservé aux administrateurs.' : undefined}
                className="rounded border border-brand-black px-4 py-2 text-sm font-semibold text-brand-black hover:bg-brand-gray disabled:opacity-60"
              >
                {exporting === 'print'
                  ? 'Préparation…'
                  : 'Imprimer la sélection'}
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
