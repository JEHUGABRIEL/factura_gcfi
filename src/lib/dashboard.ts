import type { Invoice } from '../db/db'

/**
 * Indicateurs du tableau de bord GCFI — logique pure, testable sans IndexedDB.
 *
 * GCFI émet deux types de documents : les proformas sont des devis, elles ne
 * doivent donc peser ni dans le chiffre d'affaires ni dans les impayés. Elles
 * sont comptées à part, en attente de conversion.
 */

/**
 * Les documents antérieurs au modèle GCFI n'ont pas de `documentType` : la
 * migration Dexie v3 les remplit, mais un document absent est une facture.
 */
function isInvoiceDocument(invoice: Invoice): boolean {
  return invoice.documentType !== 'proforma'
}

/** Une facture est en cours tant qu'elle n'est ni réglée ni annulée. */
function isOpen(invoice: Invoice): boolean {
  return (
    invoice.status === 'draft' ||
    invoice.status === 'sent' ||
    invoice.status === 'partial'
  )
}

export type DashboardMetrics = {
  /** Factures non payées : brouillon, envoyée, partielle. */
  openInvoices: number
  /** Proformas ni converties ni annulées. */
  pendingProformas: number
  /** Encaissements du mois en cours (factures payées). */
  revenue: number
  /** Reste dû sur les factures envoyées ou partielles. */
  unpaid: number
  /** Nombre de factures (proformas exclues). */
  totalInvoices: number
}

export function dashboardMetrics(
  invoices: Invoice[],
  now: Date,
): DashboardMetrics {
  const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`

  // Les éléments en soft-delete ne comptent dans aucun indicateur.
  const active = invoices.filter((invoice) => !invoice.deletedAt)
  const facts = active.filter(isInvoiceDocument)
  const proformas = active.filter(
    (invoice) => invoice.documentType === 'proforma',
  )

  return {
    openInvoices: facts.filter(isOpen).length,
    pendingProformas: proformas.filter(
      (invoice) =>
        invoice.status !== 'converted' && invoice.status !== 'cancelled',
    ).length,
    revenue: facts
      .filter(
        (invoice) => invoice.status === 'paid' && invoice.date.startsWith(month),
      )
      .reduce((sum, invoice) => sum + invoice.total, 0),
    unpaid: facts
      .filter(
        (invoice) => invoice.status === 'sent' || invoice.status === 'partial',
      )
      .reduce((sum, invoice) => sum + invoice.total, 0),
    totalInvoices: facts.length,
  }
}
