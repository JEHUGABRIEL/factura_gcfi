import { db } from '../db/db'
import type { Invoice } from '../db/db'
import { notifyApproval } from './approvalNotify'
import { syncPending } from './sync'
import { useAuthStore } from '../store/auth'
import { canCancelInvoice, isLockedInvoice } from './permissions'

/** Identifiant du profil connecté, écrit dans les champs `*By` du circuit. */
function currentUserId(): string | undefined {
  const { userProfile, session } = useAuthStore.getState()
  return userProfile?.id ?? session?.user.id
}

export async function stageInvoiceTransition(invoice: Invoice, patch: Partial<Invoice>) {
  if (!invoice.id || !patch.status) throw new Error('Transition incomplète.')
  const invoiceId = invoice.id
  const userId = useAuthStore.getState().session?.user.id
  if (!userId) throw new Error('Session requise pour modifier le statut.')
  await db.transaction('rw', db.invoices, async () => {
    const current = await db.invoices.get(invoiceId)
    if (!current || current.status !== invoice.status || current.deletedAt) {
      throw new Error('La facture a changé. Rechargez sa fiche.')
    }
    if (patch.status === 'cancelled' || isLockedInvoice(current)) {
      const profile = useAuthStore.getState().userProfile
      const role = profile?.disabled ? null : profile?.role
      const fields = Object.keys(patch)
      const cancellation = patch.status === 'cancelled' && canCancelInvoice(current, role) &&
        !!patch.cancelledAt && patch.cancelledBy === profile?.email &&
        (patch.cancellationReason?.trim().length ?? 0) >= 10 &&
        fields.every(field => ['status', 'cancelledAt', 'cancelledBy', 'cancellationReason'].includes(field))
      const conversion = patch.status === 'converted' && current.documentType === 'proforma' &&
        ['approved', 'sent'].includes(current.status) && fields.length === 1 &&
        (role === 'admin' || role === 'superadmin')
      if (!cancellation && !conversion) {
        throw new Error(['partial', 'paid'].includes(current.status) && patch.status === 'cancelled'
          ? 'Un document partiellement ou entièrement payé ne peut pas être annulé.'
          : 'Document verrouillé. Annulez-le pour le corriger.')
      }
    }
    // Une soumission et une décision hors ligne doivent parvenir séparément
    // au serveur, même si elles précèdent toutes deux la prochaine synchro.
    const { pendingStatusWrites = [], ...snapshot } = current
    await db.invoices.update(invoiceId, {
      ...patch, updatedAt: new Date().toISOString(), syncStatus: 'pending',
      transitionFrom: current.status, transitionUserId: userId,
      pendingStatusWrites: current.syncStatus === 'pending'
        ? [...pendingStatusWrites, snapshot] : [],
    })
  })
}

/** Prêt à imprimer → en attente d'approbation pour envoi. */
export async function submitForApproval(invoice: Invoice): Promise<void> {
  if (invoice.status !== 'ready') throw new Error('Terminez le document avant de le soumettre.')
  const now = new Date().toISOString()
  await stageInvoiceTransition(
    invoice,
    {
      status: 'pending_approval',
      approvalRequestedAt: now,
      approvalRequestedBy: currentUserId(),
      // Une ancienne décision ne doit pas rester attachée à la facture.
      approvedAt: undefined,
      approvedBy: undefined,
      rejectionReason: undefined,
    },
  )

  const invoiceId = invoice.id
  if (invoiceId && navigator.onLine) {
    void syncPending().then(async () => {
      const current = await db.invoices.get(invoiceId)
      if (current?.status === 'pending_approval' && current.syncStatus === 'synced') {
        await notifyApproval(invoiceId, 'submitted')
      }
    }).catch(error => console.warn('Synchronisation de la soumission impossible :', error))
  }
}

/** En attente → approuvée : la facture pourra être envoyée puis signée. */
export async function approveInvoice(invoice: Invoice): Promise<void> {
  const now = new Date().toISOString()
  await stageInvoiceTransition(
    invoice,
    {
      status: 'approved',
      approvedAt: now,
      approvedBy: currentUserId(),
      rejectionReason: undefined,
    },
  )

  if (invoice.id) void notifyApproval(invoice.id, 'approved')
}

/** En attente → rejetée, avec le motif affiché au demandeur. */
export async function rejectInvoice(
  invoice: Invoice,
  reason: string,
): Promise<void> {
  const trimmed = reason.trim()
  if (!trimmed) throw new Error('Le motif du rejet est obligatoire.')

  await stageInvoiceTransition(
    invoice,
    {
      status: 'rejected',
      rejectionReason: trimmed,
      approvedAt: undefined,
      approvedBy: undefined,
    },
  )

  if (invoice.id) void notifyApproval(invoice.id, 'rejected')
}
