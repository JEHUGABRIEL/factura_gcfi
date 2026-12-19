import { db } from '../db/db'
import type { Invoice } from '../db/db'
import { logInvoiceAction } from './history'
import { supabase } from './supabase'
import { syncPending } from './sync'

export type SentChannel = 'download' | 'email' | 'whatsapp'

export type SentStamp = {
  sentAt: string
  sentBy?: string
  sentChannel: SentChannel
  status?: 'paid'
}

const SENT_CHANNEL_LABELS: Record<SentChannel, string> = {
  download: 'téléchargement',
  email: 'email',
  whatsapp: 'WhatsApp',
}

/** Libellé du canal enregistré dans `sentChannel`, lisible dans une phrase. */
export function sentChannelLabel(value: string | undefined): string {
  if (!value) return '—'
  return SENT_CHANNEL_LABELS[value as SentChannel] ?? value
}

/**
 * Enregistre côté serveur un envoi hors email (téléchargement, WhatsApp).
 * Depuis le ticket 73.G, un non-admin ne peut pas écrire `sent` via
 * PostgREST : cette fonction appelle `mark-invoice-sent`, qui écrit sous le JWT de l’administrateur.
 */
export async function recordInvoiceSent(
  invoiceId: string,
  channel: Extract<SentChannel, 'download' | 'whatsapp'>,
): Promise<SentStamp> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('Connexion requise pour enregistrer l’envoi.')
  }

  // Le serveur relit la facture : pousser d'abord l'état local.
  await syncPending().catch(() => undefined)

  const { data, error } = await supabase.functions.invoke<{
    ok?: boolean
    sentAt?: string
    sentBy?: string
    status?: 'paid'
  }>('mark-invoice-sent', { body: { invoiceId, channel } })

  if (error || !data?.sentAt) {
    throw new Error(
      'Enregistrement de l’envoi impossible. Vérifiez la connexion et la synchronisation.',
    )
  }

  return {
    sentAt: data.sentAt,
    sentBy: data.sentBy,
    sentChannel: channel,
    status: data.status,
  }
}

/**
 * Recopie localement l'envoi déjà enregistré par le serveur. La ligne est
 * marquée `synced` volontairement : la repousser avec `sent` la ferait
 * refuser par la RLS pour un non-admin.
 */
export async function applyInvoiceSentLocally(
  invoice: Invoice,
  stamp: SentStamp,
): Promise<void> {
  if (!invoice.id) throw new Error('Facture sans identifiant.')

  const id = invoice.id
  await db.invoices.update(id, current => {
    if (stamp.status === 'paid' || !['approved', 'sent'].includes(current.status)) return
    current.status = 'sent'
    current.sentAt = stamp.sentAt
    current.sentBy = stamp.sentBy
    current.sentChannel = stamp.sentChannel
    current.updatedAt = stamp.sentAt
    current.syncStatus = 'synced'
  })

  if (invoice.status === 'sent' || invoice.status === 'paid' || stamp.status === 'paid') {
    await logInvoiceAction(id, 'updated', { sentAt: stamp.sentAt, sentChannel: stamp.sentChannel, resent: true })
  }
}
