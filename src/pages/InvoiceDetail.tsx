import { businessId } from '../db/businessIds'
import { useConfirmation } from '../hooks/useConfirmation'
import PageTitle from '../components/PageTitle'
import { ClipboardCheck, Download as ReceiptDownload, Trash2 as PaymentTrash, FileText as TitleIcon } from 'lucide-react'
import TableActions from '../components/TableActions'
import { reminderLabel } from '../lib/reminders'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import CopyIcon from '../components/CopyIcon'
import DuplicateInvoiceModal from '../components/DuplicateInvoiceModal'
import InvoiceHistory from '../components/InvoiceHistory'
import InvoiceShareDialog from '../components/InvoiceShareDialog'
import RejectInvoiceModal from '../components/RejectInvoiceModal'
import { db } from '../db/db'
import { downloadInvoicePdf, invoicePdfBlob } from '../pdf/exportPdf'
import { pdfFileName } from '../lib/document'
import {
  applyInvoiceSentLocally,
  recordInvoiceSent,
  sentChannelLabel,
} from '../lib/invoiceSending'
import { logInvoiceAction } from '../lib/history'
import { convertProforma } from '../lib/invoices'
import { reportInvoiceDeletion } from '../lib/securityAlerts'
import {
  approveInvoice,
  rejectInvoice,
  submitForApproval,
  stageInvoiceTransition,
} from '../lib/invoiceWorkflow'
import { formatAmount, formatDate, formatDateTime } from '../lib/format'
import {
  INVOICE_STATUSES,
  needsSignedPdf,
  STATUS_BADGE_CLASS,
  WORKFLOW_STATUSES,
  statusLabel,
} from '../lib/invoiceStatus'
import type { InvoiceStatusValue } from '../lib/invoiceStatus'
import { canTransitionStatus } from '../lib/invoiceTransitions'
import {
  canChangeStatus,
  canCancelInvoice,
  isLockedInvoice,
  canDownloadSignedPdf,
  canDecideApproval,
  canConvertProforma,
  canDeleteInvoice,
  canDeleteDocument,
  canEditInvoice,
  canDuplicateInvoice,
  canSendInvoice,
  canSubmitForApproval,
} from '../lib/permissions'
import { FALLBACK_ROLE } from '../lib/roles'
import { showToast } from '../lib/toast'
import { useAuthStore } from '../store/auth'
import { sessionHasVerifiedMfa } from '../lib/mfa'
import PaymentModal from '../components/PaymentModal'
import { addPayment, deletePayment, getInvoiceBalance } from '../lib/payments'
import type { Payment } from '../db/db'
import { downloadPaymentReceipt } from '../pdf/PaymentReceipt'
import { useMfaAssurance } from '../hooks/useMfaAssurance'
import { replaceInvoiceWithServerVersion } from '../lib/sync'

export default function InvoiceDetail() {
  const { confirm, confirmationModal } = useConfirmation()
  const { id } = useParams()
  const navigate = useNavigate()
  const userProfile = useAuthStore((state) => state.userProfile)
  const session = useAuthStore((state) => state.session)
  const mfaVerified = sessionHasVerifiedMfa(session?.access_token)
  const mfaAssurance = useMfaAssurance(session?.access_token)
  const role = userProfile?.disabled ? null : (userProfile?.role ?? FALLBACK_ROLE)
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false)
  const [isConverting, setIsConverting] = useState(false)
  const [isWorkflowBusy, setIsWorkflowBusy] = useState(false)
  const [showReject, setShowReject] = useState(false)
  const [showShare, setShowShare] = useState(false)
  const [showDuplicate, setShowDuplicate] = useState(false)
  const [showCancellation, setShowCancellation] = useState(false)
  const [activeTab, setActiveTab] = useState<'preview' | 'history'>('preview')
  const [paymentOpen, setPaymentOpen] = useState(false)
  const [receiptLoadingId, setReceiptLoadingId] = useState<string | null>(null)
  const [resolvingConflict, setResolvingConflict] = useState(false)

  /** Les erreurs s'affichent en notification, jamais dans le corps de la page. */
  function reportError(err: unknown, fallback: string) {
    showToast({
      type: 'error',
      message: err instanceof Error ? err.message : fallback,
    })
  }

  const invoice = useLiveQuery(async () => {
    if (!id) return null
    const found = await db.invoices.get(await businessId(id))
    return found ?? null
  }, [id])
  const paymentData = useLiveQuery(async () => {
    if (!invoice?.id) return null
    const payments = (await db.payments.where('invoiceId').equals(invoice.id).toArray())
      .filter(payment => !payment.deletedAt).sort((a, b) => b.date.localeCompare(a.date))
    const totalPaid = payments.reduce((total, payment) => total + payment.amount, 0)
    return { payments, totalPaid, balance: await getInvoiceBalance(invoice.id) }
  }, [invoice?.id, invoice?.updatedAt])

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
  const mayRecordPayment = invoice.documentType === 'invoice' && ['sent','partial','approved'].includes(invoice.status)
  const balance = paymentData?.balance ?? invoice.total

  async function resolveConflict() {
    if (!invoice?.syncConflict || resolvingConflict) return
    if (!await confirm({
      title: 'Utiliser la version serveur',
      message: 'Les changements de cette facture encore en attente sur ce navigateur seront abandonnés. La version enregistrée sur le serveur sera conservée.',
      confirmLabel: 'Utiliser la version serveur',
      variant: 'warning',
    })) return
    setResolvingConflict(true)
    try {
      await replaceInvoiceWithServerVersion(invoice)
      showToast({ type: 'success', message: 'Version serveur récupérée.' })
    } catch (error) {
      reportError(error, 'Impossible de récupérer la version serveur.')
    } finally {
      setResolvingConflict(false)
    }
  }

  async function handleStatusChange(status: InvoiceStatusValue) {
    if (!invoice?.id || status === invoice.status) return
    if (
      !canChangeStatus(invoice, role) ||
      !canTransitionStatus(invoice.status, status, role) ||
      (status === 'converted' && !canConvertProforma(role))
    ) {
      showToast({ type: 'error', message: 'Action non autorisée' })
      return
    }

    try {
      await stageInvoiceTransition(invoice, { status })
    } catch (err) {
      reportError(err, 'Mise à jour impossible.')
    }
  }

  async function runWorkflow(action: () => Promise<void>) {
    setIsWorkflowBusy(true)
    try {
      await action()
    } catch (err) {
      reportError(err, 'Mise à jour impossible.')
    } finally {
      setIsWorkflowBusy(false)
    }
  }

  async function handleSubmitForApproval() {
    if (!invoice) return
    if (!canSubmitForApproval(invoice, role)) {
      showToast({ type: 'error', message: 'Action non autorisée' })
      return
    }
    if (
      !await confirm({
      title: "Soumettre pour approbation",
      message: `Soumettre le document ${invoice.number} pour un envoi par WhatsApp ou email ?\n\nUn administrateur devra l’approuver avant l’envoi.`,
      confirmLabel: "Soumettre",
      variant: "warning",
    })
    ) {
      return
    }
    await runWorkflow(() => submitForApproval(invoice))
  }

  async function handleApprove() {
    if (!invoice) return
    if (!mfaAssurance.isAal2) {
      showToast({ type: 'error', message: 'Vérifiez votre second facteur avant d’approuver.' })
      return
    }
    if (!canDecideApproval(invoice, role)) {
      showToast({ type: 'error', message: 'Action non autorisée' })
      return
    }
    await runWorkflow(() => approveInvoice(invoice))
  }

  async function handleDeletePayment(payment: { id?: string; amount: number }) {
    if (!payment.id || !canDeleteInvoice(role) || !mfaVerified) {
      showToast({ type: 'error', message: 'Suppression réservée aux administrateurs avec MFA.' })
      return
    }
    if (!await confirm({
      title: 'Supprimer ce paiement',
      message: `Le paiement de ${formatAmount(payment.amount)} FCFA sera supprimé de façon réversible et le solde de la facture sera recalculé.`,
      confirmLabel: 'Supprimer le paiement',
      variant: 'danger',
    })) return
    try {
      await deletePayment(payment.id)
      showToast({ type: 'success', message: 'Paiement supprimé. Le statut et le solde de la facture ont été recalculés.' })
    } catch (error) {
      reportError(error, 'Suppression du paiement impossible.')
    }
  }

  async function handleDownloadReceipt(payment: Payment) {
    if (receiptLoadingId || !userProfile || userProfile.disabled || userProfile.mustChangePassword) return
    setReceiptLoadingId(payment.id ?? null)
    try {
      const receiptNumber = await downloadPaymentReceipt(payment)
      showToast({ type: 'success', message: `Reçu ${receiptNumber} téléchargé.` })
    } catch (error) {
      reportError(error, 'Téléchargement du reçu impossible.')
    } finally {
      setReceiptLoadingId(null)
    }
  }

  async function handleDownloadPdf() {
    if (!invoice) return

    setIsGeneratingPdf(true)
    try {
      await downloadInvoicePdf(invoice)
    } catch (err) {
      reportError(err, 'Génération du PDF impossible.')
    } finally {
      setIsGeneratingPdf(false)
    }
  }

  async function handleSendDownload() {
    if (!invoice?.id) return
    setShowShare(false)
    if (!canSendInvoice(invoice, role)) {
      showToast({ type: 'error', message: 'Action non autorisée' })
      return
    }

    setIsGeneratingPdf(true)
    try {
      await downloadInvoicePdf(invoice)
      const stamp = await recordInvoiceSent(invoice.id, 'download')
      await applyInvoiceSentLocally(invoice, stamp)
      showToast({ type: 'success', message: 'Facture envoyée au client.' })
    } catch (err) {
      reportError(err, 'Génération du PDF impossible.')
    } finally {
      setIsGeneratingPdf(false)
    }
  }

  async function handlePrintPdf() {
    if (!invoice) return

    setIsGeneratingPdf(true)
    // L'onglet doit être ouvert avant tout await : après une génération
    // asynchrone, le geste utilisateur est perdu et Chrome bloque la fenêtre.
    // (Pas d'option `noopener` ici : elle ferait renvoyer null.)
    const printWindow = window.open('', '_blank')
    if (printWindow) printWindow.opener = null

    try {
      const blob = await invoicePdfBlob(invoice)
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
      reportError(err, 'Génération du PDF impossible.')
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
      !await confirm({
      title: "Convertir la proforma",
      message: `Convertir la proforma ${invoice.number} en facture définitive ?\n\nLa proforma sera marquée « Convertie ».`,
      confirmLabel: "Convertir",
      variant: "warning",
    })
    ) {
      return
    }

    setIsConverting(true)
    try {
      const factureId = await convertProforma(invoice)
      navigate(`/invoices/${factureId}`)
    } catch (err) {
      reportError(err, 'Conversion impossible.')
    } finally {
      setIsConverting(false)
    }
  }

  async function handleDelete() {
    if (!invoice?.id) return
    if (!canDeleteDocument(invoice, role)) {
      showToast({ type: 'error', message: 'Action non autorisée' })
      return
    }
    if (!await confirm({
      title: "Supprimer la facture",
      message: `Supprimer la facture ${invoice.number} ?`,
      confirmLabel: "Supprimer",
      variant: "danger",
    })) return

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
      navigate('/invoices')
    } catch (err) {
      reportError(err, 'Suppression impossible.')
    }
  }

  const client = invoice.clientSnapshot
  // Une proforma ne se convertit qu'une fois ; une facture ne se convertit pas.
  const canConvert =
    invoice.documentType === 'proforma' &&
    ['draft', 'ready', 'rejected', 'approved', 'sent'].includes(invoice.status) &&
    canConvertProforma(role)
  const mayEdit = canEditInvoice(invoice, role)
  const mayChangeStatus = canChangeStatus(invoice, role)
  const maySubmitForApproval = canSubmitForApproval(invoice, role)
  const mayDecideApproval = canDecideApproval(invoice, role) && mfaAssurance.isAal2
  const signedPdfRestricted = needsSignedPdf(invoice.status) && !canDownloadSignedPdf(role)
  const maySend = canSendInvoice(invoice, role)
  const locked = isLockedInvoice(invoice) || ['ready', 'pending_approval'].includes(invoice.status)
  const mayDelete = canDeleteDocument(invoice, role)
  const isPendingApproval = invoice.status === 'pending_approval'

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
          <PageTitle icon={TitleIcon}>
            {invoice.number}
          </PageTitle>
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
          {invoice.status === 'sent' && invoice.sentAt && (
            <p className="mt-2 text-sm text-gray-600">
              Envoyée le {formatDateTime(invoice.sentAt)} via{' '}
              {sentChannelLabel(invoice.sentChannel)}
            </p>
          )}
        </div>

        <div className="flex flex-wrap gap-3">
          {canCancelInvoice(invoice, role) && (
            <button type="button" className="rounded border border-brand-red px-4 py-2 text-sm font-semibold text-brand-red" onClick={() => setShowCancellation(true)}>
              Annuler le document
            </button>
          )}
          {maySend && (
            <button
              type="button"
              onClick={() => setShowShare(true)}
              disabled={isGeneratingPdf}
              aria-haspopup="dialog"
              className="rounded-lg bg-brand-red px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60"
            >
              {invoice.status === 'paid' ? 'Partager au client' : invoice.status === 'sent' ? 'Renvoyer' : 'Envoyer au client'}
            </button>
          )}
          {maySubmitForApproval && (
            <button
              type="button"
              onClick={() => void handleSubmitForApproval()}
              disabled={isWorkflowBusy}
              className="rounded border border-violet-400 px-4 py-2 text-sm font-semibold text-violet-800 hover:bg-violet-50 disabled:opacity-60"
            >
              Soumettre pour approbation
            </button>
          )}
          {mayEdit && (
            <button
              type="button"
              onClick={() => navigate(`/invoices/${invoice.id}/edit`)}
              className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-brand-black hover:bg-brand-gray"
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
          {canDuplicateInvoice(invoice) && <button
            type="button"
            onClick={() => setShowDuplicate(true)}
            className="inline-flex items-center gap-2 rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-brand-black hover:bg-brand-gray"
          >
            <CopyIcon />
            {locked ? 'Créer une copie' : 'Dupliquer'}
          </button>}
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
            disabled={isGeneratingPdf || signedPdfRestricted}
            title={signedPdfRestricted ? 'PDF signé réservé aux administrateurs.' : undefined}
            className="rounded border border-brand-black px-4 py-2 text-sm font-semibold text-brand-black hover:bg-brand-gray disabled:opacity-60"
          >
            {isGeneratingPdf ? 'Génération…' : 'Télécharger PDF'}
          </button>
          <button
            type="button"
            onClick={() => void handlePrintPdf()}
            disabled={isGeneratingPdf || signedPdfRestricted}
            title={signedPdfRestricted ? 'PDF signé réservé aux administrateurs.' : undefined}
            className="rounded-lg bg-brand-red px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
          >
            Aperçu PDF / Imprimer
          </button>
        </div>
      </div>

      {invoice.syncConflict && (
        <section role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
          <p>Conflit de synchronisation. Statut sur cet appareil : <strong>{statusLabel(invoice.status)}</strong> · sur le serveur : <strong>{statusLabel(invoice.syncConflict.remoteStatus)}</strong>.</p>
          <button type="button" onClick={() => void resolveConflict()} disabled={resolvingConflict}
            className="rounded-lg border border-amber-300 bg-white px-3 py-2 font-semibold hover:bg-amber-100 disabled:opacity-50">
            Utiliser la version serveur
          </button>
        </section>
      )}
      {(role === 'admin' || role === 'superadmin') && !mfaAssurance.loading && !mfaAssurance.isAal2 && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          <p>Votre 2FA n’est pas activé. Vous ne pouvez pas approuver les factures.</p>
          <Link to="/settings/mfa" className="rounded-lg bg-[#234536] px-3 py-2 font-semibold text-white hover:bg-[#1b382b]">Activer le 2FA</Link>
        </div>
      )}

      {invoice.status === 'ready' && (
        <p className="text-sm text-stone-600">
          Vous pouvez imprimer ce document sans signature. Soumettez-le pour un envoi par WhatsApp ou email.
          {invoice.documentType === 'invoice' && ' Les paiements peuvent être enregistrés après approbation.'}
        </p>
      )}

      {mayRecordPayment && (
        <section className="ui-card space-y-3 p-4" aria-labelledby="invoice-payments-heading">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="invoice-payments-heading" className="text-lg font-semibold">Paiements</h2>
            {balance > 0 && <button type="button" onClick={() => setPaymentOpen(true)} className="rounded-lg bg-[#234536] px-4 py-2 text-sm font-semibold text-white">Enregistrer un paiement</button>}
          </div>
          <div className="flex flex-wrap gap-6 rounded-lg bg-stone-50 p-3 text-sm">
            <p>Total payé <strong>{formatAmount(paymentData?.totalPaid ?? 0)} FCFA</strong></p>
            <p>Solde restant <strong>{formatAmount(balance)} FCFA</strong></p>
            {balance < 0 && <span className="rounded bg-orange-100 px-2 py-1 font-semibold text-orange-900">Trop-perçu : {formatAmount(-balance)} FCFA</span>}
          </div>
          <div className="overflow-x-auto">
            <table className="mobile-card-table w-full text-left text-sm">
              <thead><tr><th className="p-2">Date</th><th className="p-2">Montant</th><th className="p-2">Moyen</th><th className="p-2">Référence</th><th className="p-2">Action</th></tr></thead>
              <tbody>{paymentData?.payments.map(payment => <tr key={payment.id} className="border-t">
                <td data-label="Date" className="p-2 whitespace-nowrap">{formatDate(payment.date)}</td>
                <td data-label="Montant" className="p-2 whitespace-nowrap">{formatAmount(payment.amount)} FCFA</td>
                <td data-label="Moyen" className="p-2">{payment.paymentMethod}</td>
                <td data-label="Référence" className="p-2 [overflow-wrap:anywhere]">{payment.reference || '—'}</td>
                <td data-label="Actions" className="p-2">
                  <TableActions>
                    {userProfile && !userProfile.disabled && !userProfile.mustChangePassword && <button type="button" className="text-[#234536] hover:bg-emerald-50" title="Télécharger le reçu signé" aria-label={`Télécharger le reçu du paiement de ${formatAmount(payment.amount)} FCFA`} aria-busy={receiptLoadingId === payment.id} disabled={receiptLoadingId !== null} onClick={() => void handleDownloadReceipt(payment)}><ReceiptDownload size={17} aria-hidden="true" /></button>}
                    {canDeleteInvoice(role) && mfaVerified && <button type="button" className="text-brand-red hover:bg-red-50" title="Supprimer ce paiement" aria-label={`Supprimer le paiement de ${formatAmount(payment.amount)} FCFA`} onClick={() => void handleDeletePayment(payment)}><PaymentTrash size={17} aria-hidden="true" /></button>}
                  </TableActions>
                </td>
              </tr>)}</tbody>
            </table>
            {paymentData?.payments.length === 0 && <p className="p-2 text-sm text-stone-600">Aucun paiement enregistré.</p>}
          </div>
        </section>
      )}
      {paymentOpen && <PaymentModal invoice={invoice} balance={balance} onClose={() => setPaymentOpen(false)} onSave={async payment => {
        await addPayment(payment)
        setPaymentOpen(false)
        const remaining = await getInvoiceBalance(payment.invoiceId)
        showToast({type:'success',message:`Paiement enregistré. Solde restant : ${formatAmount(remaining)} FCFA`})
      }} />}

      {isPendingApproval && (
        <section
          aria-labelledby="invoice-approval-heading"
          className="flex flex-col gap-4 rounded-xl border border-violet-200 bg-violet-50 px-4 py-4 md:flex-row md:items-center md:justify-between"
        >
          <div className="flex items-start gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-violet-100 text-violet-700">
              <ClipboardCheck aria-hidden="true" className="h-5 w-5" />
            </span>
            <div>
              <h2 id="invoice-approval-heading" className="text-sm font-semibold text-violet-950">
                {mayDecideApproval ? 'Décision d’approbation' : 'Approbation en cours'}
              </h2>
              <p className="mt-1 text-sm text-violet-900">
                Le contenu de ce document est verrouillé pendant l’approbation.
              </p>
            </div>
          </div>
          {mayDecideApproval && (
            <div className="grid shrink-0 grid-cols-2 gap-2 sm:flex">
              <button
                type="button"
                onClick={() => setShowReject(true)}
                disabled={isWorkflowBusy}
                className="rounded-lg border border-red-200 bg-white px-4 py-2.5 text-sm font-semibold text-brand-red hover:bg-red-50 disabled:opacity-60"
              >
                Rejeter
              </button>
              <button
                type="button"
                onClick={() => void handleApprove()}
                disabled={isWorkflowBusy}
                className="rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
              >
                Approuver
              </button>
            </div>
          )}
        </section>
      )}

      {locked && (
        <p className="rounded border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {['partial', 'paid'].includes(invoice.status)
            ? 'Un document partiellement ou entièrement payé ne peut pas être annulé.'
            : invoice.status === 'cancelled'
              ? (invoice.cancellationReason ? `Motif d’annulation : ${invoice.cancellationReason}` : 'Ce document est annulé.')
              : 'Ce document est verrouillé. Pour le corriger, annulez-le et créez-en un nouveau.'}
        </p>
      )}
      <RejectInvoiceModal
        open={showCancellation}
        cancellation
        invoiceNumber={invoice.number}
        onClose={() => setShowCancellation(false)}
        onReject={async reason => {
          if (!canCancelInvoice(invoice, role) || !userProfile?.email) throw new Error('Annulation non autorisée.')
          await stageInvoiceTransition(invoice, {
            status: 'cancelled', cancelledAt: new Date().toISOString(),
            cancelledBy: userProfile.email, cancellationReason: reason.trim(),
          })
          showToast({ type: 'success', message: 'Document annulé sur cet appareil.' })
        }}
      />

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
      <div className="invoice-info-grid grid min-w-0 gap-4 md:grid-cols-2">
        <section className="ui-card p-4">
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

        <section className="ui-card p-4">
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

          <section className="mt-4 space-y-2">
            <h3 className="font-semibold">Rappels</h3>
            <p>{invoice.remindersEnabled ? (invoice.reminderOffsets ?? [-2,-1,1,2]).map(reminderLabel).join(', ') || 'Aucun délai sélectionné' : 'Désactivés'}</p>
            {invoice.remindersSent?.length ? <ul>{invoice.remindersSent.map((r, i) =>
              <li key={i}>{reminderLabel(r.offset)} · {formatDate(r.sentAt)} · {r.channel === 'push' ? 'Navigateur' : 'Application'}</li>
            )}</ul> : <p>Aucun rappel envoyé.</p>}
            {mayEdit && <Link className="underline" to={`/invoices/${invoice.id}/edit#invoice-due-date`}>Configurer</Link>}
          </section>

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
                {/* Statut du circuit : affiché sans être proposé, sinon le
                    menu retomberait sur « Brouillon » et donnerait un statut
                    faux à l'écran. */}
                {WORKFLOW_STATUSES.some(
                  (status) => status.value === invoice.status,
                ) && (
                  <option value={invoice.status} disabled>
                    {statusLabel(invoice.status)}
                  </option>
                )}
                {INVOICE_STATUSES.filter(
                  (status) =>
                    status.value !== 'converted' ||
                    canConvertProforma(role),
                )
                  // « Envoyée » n'est jamais posée à la main (ticket 73.G) :
                  // c'est le flux d'envoi serveur qui la pose.
                  .filter((status) =>
                    canTransitionStatus(invoice.status, status.value, role),
                  )
                  .map((status) => (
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

          {(invoice.approvalRequestedAt || invoice.approvedAt) && (
            <dl className="mt-4 space-y-1 border-t border-gray-200 pt-3 text-sm text-brand-black">
              {invoice.approvalRequestedAt && (
                <div className="flex gap-2">
                  <dt className="w-28 text-gray-500">Soumis le</dt>
                  <dd>{formatDate(invoice.approvalRequestedAt)}</dd>
                </div>
              )}
              {invoice.approvedAt && (
                <div className="flex gap-2">
                  <dt className="w-28 text-gray-500">Approuvée le</dt>
                  <dd>{formatDate(invoice.approvedAt)}</dd>
                </div>
              )}
            </dl>
          )}
          {invoice.rejectionReason && (
            <p className="mt-4 rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
              <span className="font-semibold">Motif du rejet : </span>
              {invoice.rejectionReason}
            </p>
          )}
        </section>
      </div>

      <section className="ui-card p-4">
        <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-brand-black">
          Lignes
        </h2>
        <div className="overflow-x-auto">
          <table role="table" className="mobile-card-table w-full text-left text-sm">
            <thead role="rowgroup" className="ui-table-head">
              <tr role="row">
                <th scope="col" className="px-2 py-2 font-semibold">Description</th>
                <th scope="col" className="px-2 py-2 font-semibold">Qté</th>
                <th scope="col" className="px-2 py-2 font-semibold">Prix unitaire</th>
                <th scope="col" className="px-2 py-2 font-semibold">Total</th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              {invoice.lines.map((line, index) => (
                <tr role="row"
                  key={`${line.description}-${index}`}
                  className="border-t border-gray-100 text-brand-black"
                >
                  <td role="cell" data-label="Désignation" className="px-2 py-2">{line.description}</td>
                  <td role="cell" data-label="Qté" className="px-2 py-2">{line.quantity}</td>
                  <td role="cell" data-label="Prix unitaire" className="px-2 py-2">{formatAmount(line.unitPrice)}</td>
                  <td role="cell" data-label="Total" className="px-2 py-2">{formatAmount(line.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="invoice-info-grid grid min-w-0 gap-4 md:grid-cols-2">
        <section className="ui-card p-4">
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-brand-black">
            Notes
          </h2>
          <p className="whitespace-pre-line text-sm text-brand-black">
            {invoice.notes ?? '—'}
          </p>
        </section>

        <section className="ui-card p-4">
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

      {canDecideApproval(invoice, role) && mfaVerified && (
        <RejectInvoiceModal
          open={showReject}
          invoiceNumber={invoice.number}
          onClose={() => setShowReject(false)}
          onReject={(reason) => rejectInvoice(invoice, reason)}
        />
      )}

      {showShare && (
        <InvoiceShareDialog
          invoice={invoice}
          role={role}
          onClose={() => setShowShare(false)}
          onDownload={() => void handleSendDownload()}
        />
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
      {confirmationModal}
    </div>
  )
}
