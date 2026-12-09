import type { Invoice } from '../db/db'

/**
 * Indicateurs cumulés d'un client, calculés sur ses seuls documents actifs.
 * Les proformas sont des devis : elles sont comptées à part et n'entrent ni
 * dans le CA facturé ni dans les impayés.
 */
export type ClientMetrics = {
  /** Total des factures non annulées et non supprimées. */
  billed: number
  /** Reste dû sur les factures envoyées ou partielles. */
  unpaid: number
  invoiceCount: number
  proformaCount: number
}

function isInvoiceDocument(invoice: Invoice): boolean {
  return invoice.documentType !== 'proforma'
}

export function clientMetrics(invoices: Invoice[]): ClientMetrics {
  const active = invoices.filter((invoice) => !invoice.deletedAt)
  const facts = active.filter(isInvoiceDocument)
  const proformas = active.filter(
    (invoice) => invoice.documentType === 'proforma',
  )

  return {
    billed: facts
      .filter((invoice) => invoice.status !== 'cancelled')
      .reduce((sum, invoice) => sum + invoice.total, 0),
    unpaid: facts
      .filter(
        (invoice) => invoice.status === 'sent' || invoice.status === 'partial',
      )
      .reduce((sum, invoice) => sum + invoice.total, 0),
    invoiceCount: facts.length,
    proformaCount: proformas.length,
  }
}
