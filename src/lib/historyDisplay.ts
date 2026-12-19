import type { Invoice, InvoiceHistory, InvoiceHistoryAction } from '../db/db'
import { formatAmount, formatDate } from './format'
import { statusLabel } from './invoiceStatus'
import type { InvoiceStatusValue } from './invoiceStatus'

export const ACTION_LABELS: Record<InvoiceHistoryAction, string> = {
  payment_added: 'Paiement enregistré',
  payment_deleted: 'Paiement supprimé',
  created: 'Créée',
  auto_approved: 'Approuvée immédiatement',
  cancelled: 'Annulée',
  updated: 'Modifiée',
  status_changed: 'Statut modifié',
  converted: 'Convertie en facture',
  duplicated: 'Dupliquée',
  deleted: 'Supprimée',
  client_merged: 'Client fusionné',
}

export const FIELD_LABELS: Record<string, string> = {
  number: 'Numéro',
  documentType: 'Type de document',
  clientType: 'Type de client',
  clientId: 'Client',
  clientSnapshot: 'Client',
  walkinClient: 'Client de passage',
  objectLabel: 'Objet',
  reference: 'Référence',
  date: 'Date d’émission',
  dueDate: 'Échéance',
  lines: 'Lignes',
  subtotal: 'Sous-total',
  discount: 'Remise',
  vatRate: 'Taux de TVA',
  vatAmount: 'Montant TVA',
  total: 'Total',
  status: 'Statut',
  notes: 'Notes (NB)',
  paymentMethod: 'Mode de paiement',
  paymentDetails: 'Détails du paiement',
}

export type BeforeAfter = { before: unknown; after: unknown }

export function isBeforeAfter(value: unknown): value is BeforeAfter {
  return (
    typeof value === 'object' &&
    value !== null &&
    'before' in value &&
    'after' in value
  )
}

export function referenceId(
  changes: Record<string, unknown> | undefined,
  key: string,
): string | undefined {
  const value = changes?.[key]
  return typeof value === 'string' ? value : undefined
}

export function displayValue(field: string, value: unknown): string {
  if (value === undefined || value === null || value === '') return '—'

  if (field === 'status') {
    return statusLabel(value as InvoiceStatusValue)
  }
  if (field === 'documentType') {
    return value === 'proforma' ? 'Proforma' : 'Facture'
  }
  if (field === 'clientType') {
    return value === 'walkin' ? 'Client de passage' : 'Client enregistré'
  }
  if (field === 'date' || field === 'dueDate') {
    return formatDate(String(value))
  }
  if (
    field === 'subtotal' ||
    field === 'discount' ||
    field === 'vatAmount' ||
    field === 'total'
  ) {
    return formatAmount(Number(value))
  }
  if (field === 'vatRate') {
    return `${String(value)} %`
  }
  if (
    (field === 'clientSnapshot' || field === 'walkinClient') &&
    typeof value === 'object' &&
    'name' in value
  ) {
    return String((value as { name: unknown }).name)
  }
  if (Array.isArray(value) && field === 'lines') {
    return `${value.length} ligne(s)`
  }
  if (typeof value === 'object') {
    return JSON.stringify(value)
  }
  return String(value)
}

/**
 * Résumé d'une entrée d'historique pour la colonne « Détails ».
 * Les modifications de champs sont rendues en `avant → après`, les
 * conversions et duplications renvoient au numéro de l'autre facture.
 */
export function describeChanges(
  entry: InvoiceHistory,
  invoiceById: Map<string, Invoice>,
): string {
  const changes = entry.changes ?? {}
  if (entry.action === 'cancelled') return String(changes.reason ?? '—')
  const pairs = Object.entries(changes).filter(
    (change): change is [string, BeforeAfter] => isBeforeAfter(change[1]),
  )

  if (pairs.length > 0) {
    return pairs
      .map(
        ([field, change]) =>
          `${FIELD_LABELS[field] ?? field} : ${displayValue(field, change.before)} → ${displayValue(field, change.after)}`,
      )
      .join(' · ')
  }

  if (entry.action === 'duplicated') {
    const sourceId = referenceId(changes, 'fromInvoiceId')
    const source = sourceId ? invoiceById.get(sourceId) : undefined
    return source ? `Depuis ${source.number}` : '—'
  }

  if (entry.action === 'converted') {
    const targetId = referenceId(changes, 'toInvoiceId')
    const target = targetId ? invoiceById.get(targetId) : undefined
    return target ? `Vers ${target.number}` : '—'
  }

  if (entry.action === 'client_merged') {
    return 'Fiche client fusionnée'
  }

  if (entry.action === 'created') {
    const invoice = invoiceById.get(entry.invoiceId)
    if (!invoice) return '—'
    const type = invoice.documentType === 'proforma' ? 'Proforma' : 'Facture'
    return `${type} · ${invoice.clientSnapshot.name}`
  }

  return '—'
}
