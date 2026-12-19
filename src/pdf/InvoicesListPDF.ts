import pdfMake from 'pdfmake/build/pdfmake'
import regular from '@foliojs-fork/pdfkit/js/data/Times-Roman.afm?raw'
import bold from '@foliojs-fork/pdfkit/js/data/Times-Bold.afm?raw'
import italic from '@foliojs-fork/pdfkit/js/data/Times-Italic.afm?raw'
import boldItalic from '@foliojs-fork/pdfkit/js/data/Times-BoldItalic.afm?raw'
import { company } from '../config/company'
import type { Invoice } from '../db/db'
import { companyHeaderDefinition, companyLegalTableDefinition, paperFonts } from '../../supabase/functions/_shared/invoice-pdf'
import { formatDate } from '../lib/format'
import { statusLabel } from '../lib/invoiceStatus'

const metrics = { 'data/Times-Roman.afm': regular, 'data/Times-Bold.afm': bold, 'data/Times-Italic.afm': italic, 'data/Times-BoldItalic.afm': boldItalic }
const red = '#C8102E'
const amount = (value: number) => `${Math.round(value).toLocaleString('fr-FR').replace(/[\u202f ]/g, '\u00a0')} FCFA`

const pageSize = 20

export function invoicesListDefinition(invoices: Invoice[], byInvoice: ReadonlyMap<string, number>, filterDescription: string) {
  const rows = invoices.map(invoice => {
    const paid = invoice.id ? byInvoice.get(invoice.id) ?? 0 : 0
    return { invoice, paid, balance: invoice.total - paid }
  })
  const sum = (pick: (row: typeof rows[number]) => number) => rows.reduce((total, row) => total + pick(row), 0)
  const tableRows = rows.map(({ invoice }) => {
    const subject = Array.from(invoice.objectLabel?.trim() ?? '')
    return [
      invoice.number, formatDate(invoice.date), invoice.clientSnapshot.name,
      subject.length > 40 ? subject.slice(0, 39).join('') + '…' : subject.join(''),
      { text: amount(invoice.total), alignment: 'right' }, statusLabel(invoice.status),
    ]
  })
  const header = ['N°', 'Date', 'Client', 'Objet', 'Montant', 'Statut']
    .map(text => ({ text, bold: true, color: 'white', fillColor: red }))
  const tables = Array.from({ length: Math.max(1, Math.ceil(rows.length / pageSize)) }, (_, page) => ({
    ...(page > 0 ? { pageBreak: 'before' } : {}),
    table: { headerRows: 1, dontBreakRows: true, widths: [76, 48, 100, '*', 72, 62],
      body: [header.map(cell => ({ ...cell })), ...tableRows.slice(page * pageSize, (page + 1) * pageSize)] },
    layout: 'lightHorizontalLines',
  }))
  return {
    info: { title: 'Liste des factures', author: company.name }, pageSize: 'A4', pageMargins: [28, 28, 28, 112],
    defaultStyle: { font: 'Papier', fontSize: 8 },
    footer: (page: number, pages: number) => ({ margin: [28, 8], stack: [
      companyLegalTableDefinition(),
      { text: `Page ${page} sur ${pages}`, alignment: 'right', fontSize: 7, margin: [0, 4, 0, 0] },
    ] }),
    content: [
      companyHeaderDefinition(false),
      { margin: [45, 16, 45, 8], table: { widths: ['*'], body: [[{ text: 'LISTE DES FACTURES', alignment: 'center', bold: true, fontSize: 14 }]] } },
      { text: `Éditée le ${new Date().toLocaleDateString('fr-FR')} — ${invoices.length} factures`, alignment: 'center', margin: [0, 0, 0, 4] },
      { text: filterDescription || 'Toutes les factures', alignment: 'center', color: '#555555', margin: [0, 0, 0, 12] },
      ...tables,
      { text: `Nombre de factures : ${invoices.length}`, bold: true, alignment: 'right', margin: [0, 12, 0, 3] },
      { text: `Total général : ${amount(sum(row => row.invoice.total))}`, bold: true, alignment: 'right' },
      { text: `Total payé : ${amount(sum(row => row.paid))}`, alignment: 'right' },
      { text: `Total impayé : ${amount(sum(row => Math.max(0, row.balance)))}`, alignment: 'right' },
    ],
  }
}

export async function invoicesListPdf(invoices: Invoice[], payments: ReadonlyMap<string, number>, filterDescription: string): Promise<Blob> {
  const definition = invoicesListDefinition(invoices, payments, filterDescription)
  return new Promise((resolve, reject) => {
    const stream = pdfMake.createPdf(definition, undefined, paperFonts, metrics).getStream()
    const chunks: ArrayBuffer[] = []
    stream.on('data', (chunk: Uint8Array) => chunks.push(Uint8Array.from(chunk).buffer))
    stream.on('error', reject)
    stream.on('end', () => resolve(new Blob(chunks, { type: 'application/pdf' })))
    stream.end()
  })
}
