import { requireActiveStaff } from '../_shared/auth.ts'
import { HttpError, errorResponse, json, preflight } from '../_shared/http.ts'
import { calculateBalanceAfterPayment, type ReceiptPayment } from '../_shared/payment-receipt-pdf.ts'
import { readCompanyImages } from '../generate-signed-pdf/assets.ts'
import { renderPaymentReceipt } from './render.ts'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export async function handleRequest(req: Request) {
  if (req.method === 'OPTIONS') return preflight()
  try {
    if (req.method !== 'POST') throw new HttpError(405, 'Méthode non autorisée.')
    const { admin } = await requireActiveStaff(req)
    const body = await req.json().catch(() => null)
    if (typeof body?.paymentId !== 'string' || !UUID.test(body.paymentId)) {
      throw new HttpError(400, 'Identifiant de paiement invalide.')
    }

    const { data: payment, error: paymentError } = await admin.from('payments')
      .select('id, invoice_id, amount, date, created_at, payment_method, reference, deleted_at')
      .eq('id', body.paymentId).is('deleted_at', null).maybeSingle()
    if (paymentError) throw new HttpError(500, 'Lecture du paiement impossible.')
    if (!payment) throw new HttpError(404, 'Paiement introuvable.')

    const { data: invoice, error: invoiceError } = await admin.from('invoices')
      .select('id, number, reference, status, document_type, client_type, client_snapshot, walkin_client, total, deleted_at')
      .eq('id', payment.invoice_id).is('deleted_at', null).maybeSingle()
    if (invoiceError) throw new HttpError(500, 'Lecture de la facture impossible.')
    if (!invoice) throw new HttpError(404, 'Facture introuvable.')
    if (invoice.document_type === 'proforma' || !['approved', 'sent', 'partial', 'paid'].includes(invoice.status)) {
      throw new HttpError(409, 'Le statut de la facture ne permet pas de générer un reçu signé.')
    }

    const { data: paymentRows, error: rowsError } = await admin.from('payments')
      .select('id, amount, date, created_at').eq('invoice_id', invoice.id).is('deleted_at', null)
    if (rowsError) throw new HttpError(500, 'Lecture des paiements de la facture impossible.')
    const activePayments = (paymentRows ?? []) as ReceiptPayment[]
    const balanceAfter = calculateBalanceAfterPayment(Number(invoice.total), activePayments, payment.id)

    const { data: receiptNumber, error: numberError } = await admin.rpc(
      'get_or_create_payment_receipt_number',
      { target_payment: payment.id },
    )
    if (numberError || typeof receiptNumber !== 'string') {
      throw new HttpError(500, 'Attribution du numéro de reçu impossible.')
    }

    const clientName = invoice.client_type === 'walkin'
      ? invoice.walkin_client?.name ?? invoice.client_snapshot?.name
      : invoice.client_snapshot?.name
    if (typeof clientName !== 'string' || !clientName.trim()) {
      throw new HttpError(409, 'Nom du client indisponible pour le reçu.')
    }
    const images = await readCompanyImages(admin)
    const pdfBase64 = await renderPaymentReceipt({
      receiptNumber,
      invoiceNumber: invoice.number,
      invoiceReference: invoice.reference ?? invoice.number,
      clientName,
      paymentId: payment.id,
      paymentAmount: Number(payment.amount),
      paymentDate: payment.date,
      paymentMethod: payment.payment_method,
      paymentReference: payment.reference ?? '',
      balanceAfter,
    }, images)

    const response = json({ pdfBase64, receiptNumber })
    response.headers.set('Cache-Control', 'private, no-store')
    return response
  } catch (error) {
    return errorResponse(error)
  }
}
