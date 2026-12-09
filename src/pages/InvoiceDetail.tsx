import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { pdf } from '@react-pdf/renderer'
import { useLiveQuery } from 'dexie-react-hooks'
import CopyIcon from '../components/CopyIcon'
import DuplicateInvoiceModal from '../components/DuplicateInvoiceModal'
import InvoiceHistory from '../components/InvoiceHistory'
import { db } from '../db/db'
import InvoicePDF from '../pdf/InvoicePDF'
import { pdfFileName } from '../lib/document'
import { logInvoiceAction } from '../lib/history'
import { convertProforma } from '../lib/invoices'
import { formatAmount, formatDate } from '../lib/format'
import {
  INVOICE_STATUSES,
  STATUS_BADGE_CLASS,
  statusLabel,
} from '../lib/invoiceStatus'
import type { InvoiceStatusValue } from '../lib/invoiceStatus'
import {
  canChangeStatus,
  canConvertProforma,
  canDeleteInvoice,
  canEditInvoice,
} from '../lib/permissions'
import { FALLBACK_ROLE } from '../lib/roles'
import { showToast } from '../lib/toast'
import { useAuthStore } from '../store/auth'

export default function InvoiceDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const userProfile = useAuthStore((state) => state.userProfile)
  const role = userProfile?.disabled ? null : (userProfile?.role ?? FALLBACK_ROLE)
  const [error, setError] = useState<string | null>(null)
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false)
  const [isConverting, setIsConverting] = useState(false)
  const [showDuplicate, setShowDuplicate] = useState(false)
  const [activeTab, setActiveTab] = useState<'preview' | 'history'>('preview')

  const invoice = useLiveQuery(async () => {
    if (!id) return null
    const found = await db.invoices.get(id)
    return found ?? null
  }, [id])

  if (invoice === undefined) {
    return <p className="text-sm text-gray-500">Chargement…</p>
  }

  if (invoice === null) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-brand-red">Facture introuvable.</p>
        <Link
          to="/invoices"
          className="text-sm font-medium text-brand-black underline"
        >
          Retour aux factures
        </Link>
      </div>
    )
  }

  async function handleStatusChange(status: InvoiceStatusValue) {
    if (!invoice?.id || status === invoice.status) return
    if (
      !canChangeStatus(invoice, role) ||
      (status === 'converted' && !canConvertProforma(role))
    ) {
      showToast({ type: 'error', message: 'Action non autorisée' })
      return
    }

    const before = invoice.status
    setError(null)
    try {
      await db.invoices.update(invoice.id, {
        status,
        updatedAt: new Date().toISOString(),
        syncStatus: 'pending',
      })
      await logInvoiceAction(invoice.id, 'status_changed', {
        status: { before, after: status },
      })
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Mise à jour impossible.',
      )
    }
  }

  async function handleDownloadPdf() {
    if (!invoice || invoice.status === 'draft') return

    setError(null)
    setIsGeneratingPdf(true)
    try {
      const blob = await pdf(<InvoicePDF invoice={invoice} />).toBlob()
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = pdfFileName(invoice.number)
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(url)
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Génération du PDF impossible.',
      )
    } finally {
      setIsGeneratingPdf(false)
    }
  }

  async function handlePrintPdf() {
    if (!invoice || invoice.status === 'draft') return

    setError(null)
    setIsGeneratingPdf(true)
    // L'onglet doit être ouvert avant tout await : après une génération
    // asynchrone, le geste utilisateur est perdu et Chrome bloque la fenêtre.
    // (Pas d'option `noopener` ici : elle ferait renvoyer null.)
    const printWindow = window.open('', '_blank')
    if (printWindow) printWindow.opener = null

    try {
      const blob = await pdf(<InvoicePDF invoice={invoice} />).toBlob()
      const url = URL.createObjectURL(blob)

      if (printWindow) {
        printWindow.location.href = url
      } else {
        // Fenêtre bloquée : on propose le téléchargement à la place.
        const link = document.createElement('a')
        link.href = url
        link.download = pdfFileName(invoice.number)
        document.body.appendChild(link)
        link.click()
        link.remove()
      }

      // L'onglet a besoin de l'URL le temps du chargement du PDF.
      window.setTimeout(() => URL.revokeObjectURL(url), 60000)
    } catch (err) {
      printWindow?.close()
      setError(
        err instanceof Error ? err.message : 'Génération du PDF impossible.',
      )
    } finally {
      setIsGeneratingPdf(false)
    }
  }

  async function handleConvert() {
    if (!invoice?.id) return
    if (!canConvertProforma(role)) {
      showToast({ type: 'error', message: 'Action non autorisée' })
      return
    }
    if (
      !window.confirm(
        `Convertir la proforma ${invoice.number} en facture définitive ?\n\nLa proforma sera marquée « Convertie ».`,
      )
    ) {
      return
    }

    setError(null)
    setIsConverting(true)
    try {
      const factureId = await convertProforma(invoice)
      navigate(`/invoices/${factureId}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Conversion impossible.')
    } finally {
      setIsConverting(false)
    }
  }

  async function handleDelete() {
    if (!invoice?.id) return
    if (!canDeleteInvoice(role)) {
      showToast({ type: 'error', message: 'Action non autorisée' })
      return
    }
    if (!window.confirm(`Supprimer la facture ${invoice.number} ?`)) return

    setError(null)
    try {
      await logInvoiceAction(invoice.id, 'deleted')
      await db.invoices.update(invoice.id, {
        deletedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        syncStatus: 'pending',
      })
      navigate('/invoices')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Suppression impossible.')
    }
  }

  const client = invoice.clientSnapshot
  // Un brouillon n'est pas une facture émise : on n'en génère ni PDF ni impression.
  const isDraft = invoice.status === 'draft'
  // Une proforma ne se convertit qu'une fois ; une facture ne se convertit pas.
  const canConvert =
    invoice.documentType === 'proforma' &&
    invoice.status !== 'converted' &&
    canConvertProforma(role)
  const mayEdit = canEditInvoice(invoice, role)
  const mayChangeStatus = canChangeStatus(invoice, role)
  const mayDelete = canDeleteInvoice(role)
  const showEditNotice = role === 'secretary' && !isDraft

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link
            to="/invoices"
            className="text-sm text-gray-500 hover:text-brand-black"
          >
            ← Retour aux factures
          </Link>
          <h1 className="mt-2 text-2xl font-bold text-brand-black">
            {invoice.number}
          </h1>
          <span
            className={`mt-2 inline-block rounded px-2 py-1 text-xs font-semibold ${STATUS_BADGE_CLASS[invoice.status]}`}
          >
            {statusLabel(invoice.status)}
          </span>
          {invoice.documentType === 'proforma' && (
            <span className="ml-2 mt-2 inline-block rounded bg-brand-black px-2 py-1 text-xs font-semibold text-brand-white">
              Proforma
            </span>
          )}
        </div>

        <div className="flex flex-wrap gap-3">
          {mayEdit && (
            <button
              type="button"
              onClick={() => navigate(`/invoices/${invoice.id}/edit`)}
              className="rounded border border-gray-300 px-4 py-2 text-sm font-medium text-brand-black hover:bg-brand-gray"
            >
              Modifier
            </button>
          )}
          {mayDelete && (
            <button
              type="button"
              onClick={() => void handleDelete()}
              className="rounded border border-brand-red px-4 py-2 text-sm font-medium text-brand-red hover:bg-brand-red hover:text-white"
            >
              Supprimer
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowDuplicate(true)}
            className="inline-flex items-center gap-2 rounded border border-gray-300 px-4 py-2 text-sm font-medium text-brand-black hover:bg-brand-gray"
          >
            <CopyIcon />
            Dupliquer
          </button>
          {canConvert && (
            <button
              type="button"
              onClick={() => void handleConvert()}
              disabled={isConverting}
              className="rounded border border-brand-red px-4 py-2 text-sm font-semibold text-brand-red hover:bg-brand-red hover:text-white disabled:opacity-60"
            >
              {isConverting
                ? 'Conversion…'
                : 'Convertir en facture définitive'}
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleDownloadPdf()}
            disabled={isGeneratingPdf || isDraft}
            className="rounded border border-brand-black px-4 py-2 text-sm font-semibold text-brand-black hover:bg-brand-gray disabled:opacity-60"
          >
            {isGeneratingPdf ? 'Génération…' : 'Télécharger PDF'}
          </button>
          <button
            type="button"
            onClick={() => void handlePrintPdf()}
            disabled={isGeneratingPdf || isDraft}
            className="rounded bg-brand-red px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
          >
            Imprimer
          </button>
        </div>
      </div>

      {isDraft && (
        <p className="text-sm text-gray-500">
          Passez la facture en « Envoyée » pour générer le PDF.
        </p>
      )}

      {showEditNotice && (
        <p className="rounded border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Facture émise — contactez un administrateur pour toute correction.
        </p>
      )}

      {error && <p className="text-sm text-brand-red">{error}</p>}

      <div className="flex gap-1 border-b border-gray-200">
        <button
          type="button"
          onClick={() => setActiveTab('preview')}
          aria-pressed={activeTab === 'preview'}
          className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${
            activeTab === 'preview'
              ? 'border-brand-red text-brand-black'
              : 'border-transparent text-gray-500 hover:text-brand-black'
          }`}
        >
          Aperçu
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('history')}
          aria-pressed={activeTab === 'history'}
          className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${
            activeTab === 'history'
              ? 'border-brand-red text-brand-black'
              : 'border-transparent text-gray-500 hover:text-brand-black'
          }`}
        >
          Historique
        </button>
      </div>

      <div className={activeTab === 'preview' ? 'space-y-6' : 'hidden'}>
      <div className="grid gap-6 md:grid-cols-2">
        <section className="rounded border border-gray-200 bg-brand-white p-4">
          <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-brand-black">
            Client
          </h2>
          <p className="text-base font-semibold text-brand-black">
            {client.name}
          </p>
          <dl className="mt-2 space-y-1 text-sm text-brand-black">
            {client.phone && (
              <div className="flex gap-2">
                <dt className="w-24 text-gray-500">Téléphone</dt>
                <dd>{client.phone}</dd>
              </div>
            )}
            {client.email && (
              <div className="flex gap-2">
                <dt className="w-24 text-gray-500">Email</dt>
                <dd>{client.email}</dd>
              </div>
            )}
            {client.address && (
              <div className="flex gap-2">
                <dt className="w-24 text-gray-500">Adresse</dt>
                <dd>{client.address}</dd>
              </div>
            )}
            {client.nif && (
              <div className="flex gap-2">
                <dt className="w-24 text-gray-500">NIF</dt>
                <dd>{client.nif}</dd>
              </div>
            )}
          </dl>
        </section>

        <section className="rounded border border-gray-200 bg-brand-white p-4">
          <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-brand-black">
            Informations
          </h2>
          <dl className="space-y-1 text-sm text-brand-black">
            <div className="flex gap-2">
              <dt className="w-28 text-gray-500">Émission</dt>
              <dd>{formatDate(invoice.date)}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="w-28 text-gray-500">Échéance</dt>
              <dd>{formatDate(invoice.dueDate)}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="w-28 text-gray-500">Créée le</dt>
              <dd>{formatDate(invoice.createdAt)}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="w-28 text-gray-500">Modifiée le</dt>
              <dd>{formatDate(invoice.updatedAt)}</dd>
            </div>
          </dl>

          {mayChangeStatus ? (
            <>
              <label
                htmlFor="invoice-status"
                className="mt-4 block text-sm font-medium text-brand-black"
              >
                Statut
              </label>
              <select
                id="invoice-status"
                value={invoice.status}
                onChange={(event) =>
                  void handleStatusChange(
                    event.target.value as InvoiceStatusValue,
                  )
                }
                className="mt-1 rounded border border-gray-300 bg-brand-white px-3 py-2 text-sm text-brand-black outline-none focus:border-brand-red"
              >
                {INVOICE_STATUSES.filter(
                  (status) =>
                    status.value !== 'converted' ||
                    canConvertProforma(role),
                ).map((status) => (
                  <option key={status.value} value={status.value}>
                    {status.label}
                  </option>
                ))}
              </select>
            </>
          ) : (
            <p className="mt-4 text-sm text-gray-500">
              Statut verrouillé pour votre rôle.
            </p>
          )}
        </section>
      </div>

      <section className="rounded border border-gray-200 bg-brand-white p-4">
        <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-brand-black">
          Lignes
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-brand-gray text-xs uppercase tracking-wide text-brand-black">
              <tr>
                <th className="px-2 py-2 font-semibold">Description</th>
                <th className="px-2 py-2 font-semibold">Qté</th>
                <th className="px-2 py-2 font-semibold">Prix unitaire</th>
                <th className="px-2 py-2 font-semibold">Total</th>
              </tr>
            </thead>
            <tbody>
              {invoice.lines.map((line, index) => (
                <tr
                  key={`${line.description}-${index}`}
                  className="border-t border-gray-100 text-brand-black"
                >
                  <td className="px-2 py-2">{line.description}</td>
                  <td className="px-2 py-2">{line.quantity}</td>
                  <td className="px-2 py-2">{formatAmount(line.unitPrice)}</td>
                  <td className="px-2 py-2">{formatAmount(line.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid gap-6 md:grid-cols-2">
        <section className="rounded border border-gray-200 bg-brand-white p-4">
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-brand-black">
            Notes
          </h2>
          <p className="whitespace-pre-line text-sm text-brand-black">
            {invoice.notes ?? '—'}
          </p>
        </section>

        <section className="rounded border border-gray-200 bg-brand-white p-4">
          <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-brand-black">
            Totaux
          </h2>
          <dl className="space-y-2 text-sm text-brand-black">
            <div className="flex justify-between">
              <dt>Sous-total</dt>
              <dd>{formatAmount(invoice.subtotal)}</dd>
            </div>
            <div className="flex justify-between">
              <dt>Remise</dt>
              <dd>{formatAmount(invoice.discount)}</dd>
            </div>
            <div className="flex justify-between">
              <dt>TVA ({invoice.vatRate ?? 0} %)</dt>
              <dd>{formatAmount(invoice.vatAmount)}</dd>
            </div>
            <div className="flex justify-between border-t border-gray-200 pt-2 text-base font-bold">
              <dt>Total général</dt>
              <dd>{formatAmount(invoice.total)}</dd>
            </div>
          </dl>
        </section>
      </div>
      </div>

      {activeTab === 'history' && (
        <InvoiceHistory invoiceId={invoice.id ?? ''} />
      )}

      {showDuplicate && (
        <DuplicateInvoiceModal
          invoice={invoice}
          onClose={() => setShowDuplicate(false)}
          onDuplicated={(newId) => {
            setShowDuplicate(false)
            navigate(`/invoices/${newId}/edit`)
          }}
        />
      )}
    </div>
  )
}
