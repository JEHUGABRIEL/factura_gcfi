import type { Invoice, InvoiceHistory } from '../db/db'

/**
 * Helpers de la page des demandes d'approbation (ticket 73.E). Les fonctions
 * sont pures pour être testées hors navigateur : la page ne fait que les
 * appliquer aux données Dexie.
 */

/** Factures en attente, les plus anciennes demandes d'abord. */
export function pendingApprovals(
  invoices: readonly Invoice[],
): Invoice[] {
  return invoices
    .filter(
      (invoice) =>
        invoice.status === 'pending_approval' && !invoice.deletedAt,
    )
    .sort((a, b) =>
      (a.approvalRequestedAt ?? '').localeCompare(
        b.approvalRequestedAt ?? '',
      ),
    )
}

function statusAfter(entry: InvoiceHistory): string | null {
  const status = entry.changes?.status as { after?: unknown } | undefined
  return typeof status?.after === 'string' ? status.after : null
}

/**
 * Email de la personne qui a soumis la facture, lu dans le journal local
 * (`status_changed` vers `pending_approval`). `approvalRequestedBy` est un
 * uuid de profil : le journal est la seule source du libellé hors ligne.
 */
export function requesterEmail(
  entries: readonly InvoiceHistory[],
): string | null {
  const submission = entries
    .filter(
      (entry) =>
        entry.action === 'status_changed' &&
        statusAfter(entry) === 'pending_approval',
    )
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp))[0]

  return submission?.userEmail ?? null
}
