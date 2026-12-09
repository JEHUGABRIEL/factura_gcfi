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

export type MonthlyRevenue = {
  /** Clé stable AAAA-MM. */
  key: string
  /** Libellé court pour l'axe : Jan, Fév, Mar… */
  label: string
  /** Libellé complet pour les infobulles : Janvier 2026… */
  fullLabel: string
  /** Encaissements du mois (factures payées). */
  revenue: number
}

const SHORT_MONTHS = [
  'Jan',
  'Fév',
  'Mar',
  'Avr',
  'Mai',
  'Juin',
  'Juil',
  'Août',
  'Sep',
  'Oct',
  'Nov',
  'Déc',
]

const LONG_MONTHS = [
  'Janvier',
  'Février',
  'Mars',
  'Avril',
  'Mai',
  'Juin',
  'Juillet',
  'Août',
  'Septembre',
  'Octobre',
  'Novembre',
  'Décembre',
]

function monthKey(year: number, monthIndex: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}`
}

function localDateKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

/** Six derniers mois d'encaissements, du plus ancien au mois en cours. */
export function revenueByMonth(
  invoices: Invoice[],
  now: Date,
  months = 6,
): MonthlyRevenue[] {
  const revenueByKey = new Map<string, number>()

  for (const invoice of invoices) {
    if (invoice.deletedAt || !isInvoiceDocument(invoice)) continue
    if (invoice.status !== 'paid') continue

    const key = invoice.date.slice(0, 7)
    revenueByKey.set(key, (revenueByKey.get(key) ?? 0) + invoice.total)
  }

  const series: MonthlyRevenue[] = []

  for (let offset = months - 1; offset >= 0; offset -= 1) {
    const date = new Date(now.getFullYear(), now.getMonth() - offset, 1)
    const key = monthKey(date.getFullYear(), date.getMonth())

    series.push({
      key,
      label: SHORT_MONTHS[date.getMonth()],
      fullLabel: `${LONG_MONTHS[date.getMonth()]} ${date.getFullYear()}`,
      revenue: revenueByKey.get(key) ?? 0,
    })
  }

  return series
}

/**
 * Factures envoyées ou partielles dont l'échéance (ou, à défaut, la date
 * d'émission) remonte à plus de `days` jours.
 */
export function overdueInvoiceCount(
  invoices: Invoice[],
  now: Date,
  days = 30,
): number {
  const cutoff = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  cutoff.setDate(cutoff.getDate() - days)
  const cutoffKey = localDateKey(cutoff)

  return invoices.filter((invoice) => {
    if (invoice.deletedAt || !isInvoiceDocument(invoice)) return false
    if (invoice.status !== 'sent' && invoice.status !== 'partial') return false

    const due = (invoice.dueDate ?? invoice.date).slice(0, 10)
    return due < cutoffKey
  }).length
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
