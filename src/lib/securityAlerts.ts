import { supabase } from './supabase'
import { isTestSessionEnabled } from './testSession'

type SecurityAlertBody = { event: 'invoice_deleted'; invoiceId: string; number: string }

/**
 * Alerte de sécurité côté serveur. Best-effort : une panne réseau ou une
 * fonction non déployée ne doit jamais bloquer l'action métier.
 */
async function sendSecurityAlert(body: SecurityAlertBody): Promise<void> {
  if (isTestSessionEnabled) return

  try {
    const { error } = await supabase.functions.invoke('security-alert', { body })
    if (error) {
      console.warn('Alerte de sécurité non transmise :', error.message)
    }
  } catch (error) {
    console.warn(
      'Alerte de sécurité non transmise :',
      error instanceof Error ? error.message : error,
    )
  }
}

/** Suppression douce d'une facture, après l'écriture locale du journal. */
export function reportInvoiceDeletion(invoice: {
  id?: string
  number: string
}): void {
  if (!invoice.id) return
  void sendSecurityAlert({
    event: 'invoice_deleted',
    invoiceId: invoice.id,
    number: invoice.number,
  })
}
