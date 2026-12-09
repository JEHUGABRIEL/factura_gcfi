import type { Invoice } from '../db/db'
import { formatDate } from './format.ts'
import { statusLabel } from './invoiceStatus.ts'

/** Date locale au format AAAA-MM-JJ pour les noms de fichiers. */
export function exportDateStamp(date = new Date()): string {
  const pad = (part: number) => String(part).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function bulkPdfFileName(date = new Date()): string {
  return `GCFI-factures-${exportDateStamp(date)}.pdf`
}

export function bulkCsvFileName(date = new Date()): string {
  return `GCFI-factures-${exportDateStamp(date)}.csv`
}

const CSV_HEADERS = [
  'Numéro',
  'Date',
  'Client',
  'Objet',
  'Montant HT',
  'Statut',
] as const

function csvCell(value: string): string {
  return /[";\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value
}

/**
 * CSV des documents sélectionnés, séparé par des points-virgules (Excel
 * français) et précédé du BOM UTF-8 pour que les accents s'affichent.
 */
export function invoicesToCsv(invoices: Invoice[]): string {
  const rows = invoices.map((invoice) => [
    invoice.number,
    formatDate(invoice.date),
    invoice.clientSnapshot.name,
    invoice.objectLabel ?? '',
    String(invoice.subtotal - invoice.discount),
    statusLabel(invoice.status),
  ])

  const content = [CSV_HEADERS, ...rows]
    .map((row) => row.map((cell) => csvCell(String(cell))).join(';'))
    .join('\r\n')

  return `\uFEFF${content}`
}
