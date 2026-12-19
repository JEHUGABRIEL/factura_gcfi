import { Buffer } from 'node:buffer'
import PdfPrinter from 'npm:pdfmake@0.2.20/src/printer.js'
import { PNG } from 'npm:pngjs@7.0.0'
import { invoiceDefinition, paperFonts, type InvoiceRow } from '../_shared/invoice-pdf.ts'
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { HttpError } from '../_shared/http.ts'
import { readCompanyImages } from './assets.ts'

const printer = new PdfPrinter(paperFonts)

export async function renderStoredInvoicePdf(
  row: InvoiceRow & { id: string; approved_by?: string | null },
  caller: SupabaseClient,
  admin: SupabaseClient,
) {
  const { data, error } = await caller.from('payments')
    .select('date, amount, payment_method').eq('invoice_id', row.id).is('deleted_at', null).order('date')
  if (error) throw new HttpError(500, 'Lecture des paiements impossible.')
  const payments = (data ?? []).map(payment => ({ ...payment, amount: Number(payment.amount) }))
  const totalPaid = payments.reduce((sum, payment) => sum + payment.amount, 0)
  let approverLabel: string | undefined
  if (typeof row.approved_by === 'string' && /^[\da-f-]{36}$/i.test(row.approved_by)) {
    const { data: approver } = await admin.from('profiles')
      .select('full_name, email').eq('id', row.approved_by).maybeSingle()
    approverLabel = approver?.full_name?.trim() || approver?.email
  }
  return renderSignedPdf({
    ...row, payments, total_paid: totalPaid, balance: Number(row.total) - totalPaid,
    approved_by_label: approverLabel,
  }, await readCompanyImages(admin))
}

/** Renforce les traits sur les copies utilisées pour le PDF. */
export function darkenInk(bytes: Buffer): string {
  const png = PNG.sync.read(bytes)
  for (let index = 0; index < png.data.length; index += 4) {
    const lightest = Math.max(png.data[index], png.data[index + 1], png.data[index + 2])
    const darkest = Math.min(png.data[index], png.data[index + 1], png.data[index + 2])
    const factor = 1 - 0.28 * (1 - darkest / 255)
    for (let channel = 0; channel < 3; channel++) {
      png.data[index + channel] = Math.round(png.data[index + channel] * factor)
    }
    const ink = 1 - (lightest + darkest) / 510
    png.data[index + 3] = Math.min(255, Math.round(png.data[index + 3] * (1 + 0.8 * ink)))
  }
  return PNG.sync.write(png).toString('base64')
}

export async function renderSignedPdf(row: InvoiceRow, images: { signature: Buffer; cachet: Buffer }) {
  const pdf = printer.createPdfKitDocument(invoiceDefinition(row, {
    signature: darkenInk(images.signature),
    cachet: darkenInk(images.cachet),
  }))
  const chunks: Buffer[] = []
  pdf.end()
  for await (const chunk of pdf) chunks.push(chunk)
  return Buffer.concat(chunks).toString('base64')
}
