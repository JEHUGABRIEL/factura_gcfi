import TableActions from '../components/TableActions'
import { Check, X } from 'lucide-react'
import Pagination from '../components/Pagination'
import { usePagination } from '../hooks/usePagination'
import PageTitle from '../components/PageTitle'
import { ClipboardCheck as TitleIcon } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import RejectInvoiceModal from '../components/RejectInvoiceModal'
import { db } from '../db/db'
import type { Invoice } from '../db/db'
import { pendingApprovals, requesterEmail } from '../lib/approvals'
import { formatAmount, formatDateTime } from '../lib/format'
import { approveInvoice, rejectInvoice } from '../lib/invoiceWorkflow'
import { canDecideApproval } from '../lib/permissions'
import { FALLBACK_ROLE } from '../lib/roles'
import { showToast } from '../lib/toast'
import { useAuthStore } from '../store/auth'
import { useMfaAssurance } from '../hooks/useMfaAssurance'

/**
 * Demandes d'approbation (ticket 73.E). Le PDG y voit les factures
 * `pending_approval` et décide directement, sans passer par la fiche.
 */
export default function Approvals() {
  const userProfile = useAuthStore((state) => state.userProfile)
  const session = useAuthStore((state) => state.session)
  const { isAal2: mfaVerified, loading: mfaLoading } = useMfaAssurance(session?.access_token)
  const role = userProfile?.disabled ? null : (userProfile?.role ?? FALLBACK_ROLE)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [rejectTarget, setRejectTarget] = useState<Invoice | null>(null)

  const requests = useLiveQuery(async () => {
    const invoices = pendingApprovals(
      await db.invoices.where('status').equals('pending_approval').toArray(),
    )
    const ids = invoices.flatMap((invoice) => (invoice.id ? [invoice.id] : []))
    const entries =
      ids.length > 0
        ? await db.invoice_history.where('invoiceId').anyOf(ids).toArray()
        : []

    return invoices.map((invoice) => ({
      invoice,
      requestedBy: requesterEmail(
        entries.filter((entry) => entry.invoiceId === invoice.id),
      ),
    }))
  }, [])

  async function handleApprove(invoice: Invoice) {
    if (!invoice.id) return
    if (mfaLoading || !mfaVerified) {
      showToast({ type: 'error', message: 'Vérifiez votre second facteur avant de décider.' })
      return
    }
    if (!canDecideApproval(invoice, role)) {
      showToast({ type: 'error', message: 'Action non autorisée' })
      return
    }

    setBusyId(invoice.id)
    try {
      await approveInvoice(invoice)
      showToast({ type: 'success', message: 'Facture approuvée et signée' })
    } catch (err) {
      showToast({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'Approbation impossible.',
      })
    } finally {
      setBusyId(null)
    }
  }

  const pagination = usePagination(requests ?? [])

  return (
    <div className="space-y-3">
      <div>
        <PageTitle icon={TitleIcon}>
          Demandes d’approbation
        </PageTitle>
        <p className="mt-1 text-sm text-gray-500">
          Factures soumises par la secrétaire, en attente de votre décision.
        </p>
      </div>

      {(role === 'admin' || role === 'superadmin') && !mfaLoading && !mfaVerified && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          <p>Vous devez activer la double authentification (2FA) pour approuver une facture.</p>
          <Link to="/settings/mfa" className="rounded-lg bg-[#234536] px-3 py-2 font-semibold text-white hover:bg-[#1b382b]">Activer le 2FA</Link>
        </div>
      )}

      <div className="overflow-x-auto ui-card">
        <table role="table" className="mobile-card-table w-full text-left text-sm">
          <thead role="rowgroup" className="ui-table-head">
            <tr role="row">
              <th scope="col" className="px-4 py-3 font-semibold">Numéro</th>
              <th scope="col" className="px-4 py-3 font-semibold">Client</th>
              <th scope="col" className="px-4 py-3 font-semibold">Montant</th>
              <th scope="col" className="px-4 py-3 font-semibold">Demandée le</th>
              <th scope="col" className="px-4 py-3 font-semibold">Demandée par</th>
              <th scope="col" className="px-4 py-3 text-right font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody role="rowgroup">
            {requests === undefined && (
              <tr role="row">
                <td role="cell" colSpan={6} className="px-4 py-6 text-center text-gray-500">
                  Chargement…
                </td>
              </tr>
            )}

            {requests !== undefined && requests.length === 0 && (
              <tr role="row">
                <td role="cell" colSpan={6} className="px-4 py-6 text-center text-gray-500">
                  Aucune facture en attente d’approbation.
                </td>
              </tr>
            )}

            {pagination.items.map(({ invoice, requestedBy }) => (
              <tr role="row"
                key={invoice.id}
                className="border-t border-gray-100 text-brand-black"
              >
                <td role="cell" data-label="Numéro" className="whitespace-nowrap px-4 py-3 font-medium">
                  <Link
                    to={`/invoices/${invoice.id}`}
                    className="hover:underline"
                  >
                    {invoice.number}
                  </Link>
                </td>
                <td role="cell" data-label="Client" className="px-4 py-3">{invoice.clientSnapshot.name}</td>
                <td role="cell" data-label="Montant" className="whitespace-nowrap px-4 py-3">
                  {formatAmount(invoice.total)}
                </td>
                <td role="cell" data-label="Demandée le" className="whitespace-nowrap px-4 py-3">
                  {formatDateTime(invoice.approvalRequestedAt)}
                </td>
                <td role="cell" data-label="Demandée par" className="px-4 py-3">{requestedBy ?? '—'}</td>
                <td role="cell" data-label="Actions" className="whitespace-nowrap px-4 py-3 text-right">
                  <TableActions>
                    <button
                      type="button"
                      onClick={() => void handleApprove(invoice)}
                      disabled={busyId === invoice.id || mfaLoading || !mfaVerified}
                      title="Approuver" aria-label={`Approuver ${invoice.number}`}
                      className="text-emerald-700 hover:bg-emerald-50"
                    >
                      <Check size={17} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setRejectTarget(invoice)}
                      disabled={busyId === invoice.id || mfaLoading || !mfaVerified}
                      title="Rejeter" aria-label={`Rejeter ${invoice.number}`}
                      className="text-brand-red hover:bg-red-50"
                    >
                      <X size={17} aria-hidden="true" />
                    </button>
                  </TableActions>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pagination {...pagination} />

      {rejectTarget && (
        <RejectInvoiceModal
          open
          invoiceNumber={rejectTarget.number}
          onClose={() => setRejectTarget(null)}
          onReject={async (reason) => {
            await rejectInvoice(rejectTarget, reason)
            showToast({ type: 'success', message: 'Facture rejetée.' })
          }}
        />
      )}
    </div>
  )
}
