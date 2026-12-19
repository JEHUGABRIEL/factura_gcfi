import pdfMake from 'pdfmake/build/pdfmake'
import regular from '@foliojs-fork/pdfkit/js/data/Times-Roman.afm?raw'
import bold from '@foliojs-fork/pdfkit/js/data/Times-Bold.afm?raw'
import italic from '@foliojs-fork/pdfkit/js/data/Times-Italic.afm?raw'
import boldItalic from '@foliojs-fork/pdfkit/js/data/Times-BoldItalic.afm?raw'
import { invoiceDefinition, paperFonts } from '../../supabase/functions/_shared/invoice-pdf'
import type { Invoice, Payment } from '../db/db'
import { getInvoicePaidAmount } from '../lib/payments'
import { db } from '../db/db'

const metrics = {
  'data/Times-Roman.afm': regular,
  'data/Times-Bold.afm': bold,
  'data/Times-Italic.afm': italic,
  'data/Times-BoldItalic.afm': boldItalic,
}

export async function localPdf(invoice: Invoice): Promise<Blob> {
  const payments: Payment[] = invoice.id
    ? (await db.payments.where('invoiceId').equals(invoice.id).toArray()).filter(p => !p.deletedAt)
    : []
  const totalPaid = await getInvoicePaidAmount(invoice.id ?? '')
  const definition = invoiceDefinition({
    ...invoice,
    document_type: invoice.documentType,
    client_type: invoice.clientType,
    client_snapshot: invoice.clientSnapshot,
    walkin_client: invoice.walkinClient ?? null,
    reference: invoice.reference ?? null,
    object_label: invoice.objectLabel ?? null,
    vat_rate: invoice.vatRate ?? 0,
    vat_amount: invoice.vatAmount ?? 0,
    notes: invoice.notes ?? null,
    payment_method: invoice.paymentMethod ?? null,
    payment_details: invoice.paymentDetails ?? null,
    payments: payments.map(p => ({ date: p.date, amount: p.amount, payment_method: p.paymentMethod })),
    total_paid: totalPaid,
    balance: invoice.total - totalPaid,
  })
  return new Promise((resolve, reject) => {
    const stream = pdfMake.createPdf(definition, undefined, paperFonts, metrics).getStream()
    const chunks: ArrayBuffer[] = []
    stream.on('data', (chunk: Uint8Array) => chunks.push(Uint8Array.from(chunk).buffer))
    stream.on('error', reject)
    stream.on('end', () => resolve(new Blob(chunks, { type: 'application/pdf' })))
    stream.end()
  })
}
