import { db, uuid } from '../db/db.ts'
import type { Invoice, Payment } from '../db/db.ts'

export async function getInvoicePaidAmount(invoiceId: string) {
  const rows = await db.payments.where('invoiceId').equals(invoiceId).toArray()
  return rows.reduce((sum, payment) => sum + (payment.deletedAt ? 0 : payment.amount), 0)
}

export async function getInvoiceBalance(invoiceId: string) {
  return db.transaction('r', db.invoices, db.payments, async () => {
    const invoice = await db.invoices.get(invoiceId)
    if (!invoice) throw new Error('Facture introuvable.')
    return invoice.total - await getInvoicePaidAmount(invoiceId)
  })
}

export function computeInvoiceStatus(invoice: Invoice, paidAmount: number): Invoice['status'] {
  if (invoice.documentType === 'proforma' || !['approved','sent','partial','paid'].includes(invoice.status)) return invoice.status
  if (paidAmount === 0) return invoice.paymentBaseStatus ?? (invoice.status === 'approved' ? 'approved' : 'sent')
  return paidAmount >= invoice.total ? 'paid' : 'partial'
}

type Input = Pick<Payment, 'invoiceId' | 'amount' | 'date' | 'paymentMethod' | 'reference' | 'notes'>
type Actor = { id: string; email?: string; mayDelete: boolean }

async function currentActor(): Promise<Actor> {
  const { useAuthStore } = await import('../store/auth')
  const { sessionHasVerifiedMfa } = await import('./mfa')
  const { session, userProfile } = useAuthStore.getState()
  if (!session || !userProfile || userProfile.disabled || userProfile.mustChangePassword) throw new Error('Compte actif requis.')
  return { id: session.user.id, email: session.user.email, mayDelete: userProfile.role !== 'secretary' && sessionHasVerifiedMfa(session.access_token) }
}

export async function applyPayment(change: Input | string, actor: Actor) {
  return db.transaction('rw', db.payments, db.invoices, db.invoice_history, async () => {
    const now = new Date().toISOString()
    let payment: Payment
    if (typeof change === 'string') {
      if (!actor.mayDelete) throw new Error('Suppression réservée aux administrateurs avec MFA.')
      const existing = await db.payments.get(change)
      if (!existing) throw new Error('Paiement introuvable.')
      if (existing.deletedAt) return change
      payment = { ...existing, deletedAt: now, updatedAt: now, syncStatus: 'pending' }
    } else {
      if (!Number.isSafeInteger(change.amount) || change.amount <= 0 || !Number.isFinite(Date.parse(change.date)) || !change.paymentMethod.trim()) throw new Error('Montant, date ou moyen de paiement invalide.')
      payment = { ...change, id: uuid(), userId: actor.id, date: new Date(change.date).toISOString(), createdAt: now, updatedAt: now, syncStatus: 'pending' }
    }
    const invoice = await db.invoices.get(payment.invoiceId)
    if (!invoice || invoice.deletedAt) throw new Error('Facture introuvable.')
    await db.payments.put(payment)
    const base = invoice.status === 'approved' || invoice.status === 'sent' ? invoice.status : invoice.paymentBaseStatus
    const status = computeInvoiceStatus(invoice, await getInvoicePaidAmount(payment.invoiceId))
    if (status !== invoice.status) await db.invoices.update(payment.invoiceId, { status, paymentBaseStatus: base,
      paymentSourceStatus: invoice.syncStatus === 'pending' ? invoice.paymentSourceStatus ?? invoice.status : undefined })
    await db.invoice_history.add({ remoteId: uuid(), invoiceId: payment.invoiceId, action: payment.deletedAt ? 'payment_deleted' : 'payment_added', timestamp: now, userId: actor.id, userEmail: actor.email, changes: { paymentId: payment.id, amount: payment.amount }, syncStatus: 'pending' })
    return payment.id!
  })
}

export async function addPayment(payment: Input) { return applyPayment(payment, await currentActor()) }
export async function deletePayment(paymentId: string) { await applyPayment(paymentId, await currentActor()) }
