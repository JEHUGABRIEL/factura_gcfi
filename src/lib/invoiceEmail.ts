import type { SentStamp } from './invoiceSending'
import { supabase } from './supabase'
import { syncPending } from './sync'

async function functionErrorMessage(error: unknown): Promise<string> {
  const context = (error as { context?: unknown } | null)?.context

  if (context instanceof Response) {
    try {
      const payload = (await context.clone().json()) as { error?: unknown }
      if (typeof payload.error === 'string' && payload.error) {
        return payload.error
      }
    } catch {
      // Corps non JSON : on garde le message générique.
    }
  }

  if (error instanceof Error && error.message) return error.message
  return 'Envoi de l’email impossible.'
}

/**
 * Envoie la facture approuvée en PDF signé via l'Edge Function
 * `send-invoice-email`. Lève une erreur lisible par l'interface quand
 * l'email n'est pas configuré ou que la facture n'est pas encore synchronisée.
 */
export async function sendInvoiceEmail(
  invoiceId: string,
  to: string,
): Promise<SentStamp> {
  // Le serveur relit la facture avec la clé service_role : il faut d'abord
  // pousser l'état local (statut approuvé, client, lignes) sinon il répond
  // 404/409. Un échec de synchronisation n'empêche pas l'appel : la ligne
  // peut déjà être à jour côté Supabase.
  if (typeof navigator === 'undefined' || navigator.onLine) {
    await syncPending().catch(() => undefined)
  }

  const { data, error } = await supabase.functions.invoke<{
    ok?: boolean
    sent?: boolean
    reason?: string
    sentAt?: string
    sentBy?: string
    status?: 'paid'
  }>('send-invoice-email', { body: { invoiceId, to } })

  if (error) {
    const context = (error as { context?: Response }).context
    if (context?.status === 404) {
      throw new Error(
        'Facture introuvable sur le serveur : synchronisez-la avant l’envoi.',
      )
    }
    throw new Error(await functionErrorMessage(error))
  }

  if (!data?.sent) {
    if (data?.reason === 'email_not_configured') {
      throw new Error(
        'L’envoi d’email n’est pas configuré. Contactez un administrateur.',
      )
    }
    throw new Error('Envoi de l’email impossible.')
  }
  if (!data.sentAt) {
    throw new Error('Envoi non enregistré côté serveur. Rechargez la facture.')
  }

  return {
    sentAt: data.sentAt,
    sentBy: data.sentBy,
    sentChannel: 'email',
    status: data.status,
  }
}
