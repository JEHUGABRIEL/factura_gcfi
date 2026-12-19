import { requireAdmin } from '../_shared/auth.ts'
import { HttpError, errorResponse, json, preflight } from '../_shared/http.ts'
import {
  logSecurityEvent,
  recordSecurityEvent,
  sendSecurityAlert,
} from '../_shared/security.ts'
import { needsSignedPdf } from '../_shared/signed-status.ts'
import { readCompanyImages } from './assets.ts'
import { renderSignedPdf } from './render.ts'

export async function handleRequest(req: Request) {
  if (req.method === 'OPTIONS') return preflight()
  try {
    if (req.method !== 'POST') throw new HttpError(405, 'Méthode non autorisée.')
    const { admin, caller, user, profile } = await requireAdmin(req)
    const body = await req.json().catch(() => null)
    if (typeof body?.invoiceId !== 'string' || !body.invoiceId.trim()) {
      throw new HttpError(400, 'Identifiant de facture requis.')
    }
    const { data: row, error } = await admin.from('invoices').select('*')
      .eq('id', body.invoiceId).is('deleted_at', null).maybeSingle()
    if (error) throw new HttpError(500, 'Lecture de la facture impossible.')
    if (!row) throw new HttpError(404, 'Facture introuvable.')
    if (!needsSignedPdf(row.status)) {
      throw new HttpError(409, 'Statut incompatible avec la signature.')
    }
    const { data: paymentRows, error: paymentError } = await caller.from('payments')
      .select('date, amount, payment_method').eq('invoice_id', row.id).is('deleted_at', null).order('date')
    if (paymentError) throw new HttpError(500, 'Lecture des paiements impossible.')
    row.payments = paymentRows ?? []
    row.total_paid = row.payments.reduce((sum: number, payment: { amount: number }) => sum + Number(payment.amount), 0)
    row.balance = Number(row.total) - row.total_paid
    if (typeof row.approved_by === 'string' && /^[\da-f-]{36}$/i.test(row.approved_by)) {
      const { data: approver } = await admin.from('profiles')
        .select('full_name, email').eq('id', row.approved_by).maybeSingle()
      row.approved_by_label = approver?.full_name?.trim() || approver?.email
    }
    const images = await readCompanyImages(admin)
    const pdfBase64 = await renderSignedPdf(row, images)

    const event = {
      type: 'signed_pdf_generated' as const,
      severity: 'info' as const,
      actorId: user.id,
      actorEmail: user.email ?? profile.email,
      subject:
        typeof row.number === 'string' ? row.number : String(row.id),
      details: { invoiceId: row.id, status: row.status },
    }
    logSecurityEvent(event)
    try {
      await recordSecurityEvent(admin, event)
      await sendSecurityAlert(admin, event)
    } catch (error) {
      console.error(
        'security_alert_signed_pdf_failed:',
        error instanceof Error ? error.message : error,
      )
    }

    const response = json({ pdfBase64 })
    response.headers.set('Cache-Control', 'private, no-store')
    return response
  } catch (error) {
    return errorResponse(error)
  }
}
