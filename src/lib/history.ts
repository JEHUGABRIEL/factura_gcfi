import { db } from '../db/db'
import type { InvoiceHistory, InvoiceHistoryAction } from '../db/db'
import { useAuthStore } from '../store/auth'

/**
 * Journalise une action sur une facture dans la table locale.
 *
 * L'écriture d'historique ne doit jamais faire échouer l'action métier : si
 * IndexedDB refuse l'entrée, l'erreur est signalée en console mais la facture
 * reste enregistrée.
 */
export async function logInvoiceAction(
  invoiceId: string,
  action: InvoiceHistoryAction,
  changes?: Record<string, unknown>,
): Promise<void> {
  const session = useAuthStore.getState().session
  const entry: InvoiceHistory = {
    invoiceId,
    action,
    timestamp: new Date().toISOString(),
    userId: session?.user.id,
    userEmail: session?.user.email ?? undefined,
    changes,
    syncStatus: 'pending',
  }

  try {
    await db.invoice_history.add(entry)
  } catch (error) {
    console.error('Action non enregistrée dans l’historique :', error)
  }
}
