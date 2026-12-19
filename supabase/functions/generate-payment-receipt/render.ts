import { Buffer } from 'node:buffer'
import PdfPrinter from 'npm:pdfmake@0.2.20/src/printer.js'
import { paperFonts, paymentReceiptDefinition, type PaymentReceiptData } from '../_shared/payment-receipt-pdf.ts'
import type { SigningImages } from '../_shared/invoice-pdf.ts'
import { darkenInk } from '../generate-signed-pdf/render.ts'

const printer = new PdfPrinter(paperFonts)

export async function renderPaymentReceipt(data: PaymentReceiptData, images: { signature: Buffer; cachet: Buffer }) {
  const signingImages: SigningImages = {
    signature: darkenInk(images.signature),
    cachet: darkenInk(images.cachet),
  }
  const pdf = printer.createPdfKitDocument(paymentReceiptDefinition(data, signingImages))
  const chunks: Buffer[] = []
  pdf.end()
  for await (const chunk of pdf) chunks.push(chunk)
  return Buffer.concat(chunks).toString('base64')
}
