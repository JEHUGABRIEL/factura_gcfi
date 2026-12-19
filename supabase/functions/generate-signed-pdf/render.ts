import { Buffer } from 'node:buffer'
import PdfPrinter from 'npm:pdfmake@0.2.20/src/printer.js'
import { PNG } from 'npm:pngjs@7.0.0'
import { invoiceDefinition, paperFonts, type InvoiceRow } from '../_shared/invoice-pdf.ts'

const printer = new PdfPrinter(paperFonts)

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
