import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { HttpError } from './http.ts'

export type SentChannel = 'download' | 'email' | 'whatsapp'

export type SentStamp = {
  sentAt: string
  sentBy: string
  sentChannel: SentChannel
  status?: 'paid'
}

/** Le JWT de l’administrateur porte son identité jusque dans le trigger SQL. */
export async function markInvoiceSent(
  caller: SupabaseClient,
  invoiceId: string,
  channel: SentChannel,
  userId: string,
): Promise<SentStamp> {
  const sentAt = new Date().toISOString()

  const { data, error } = await caller
    .from('invoices')
    .update({
      status: 'sent',
      sent_at: sentAt,
      sent_by: userId,
      sent_channel: channel,
      updated_at: sentAt,
    })
    .eq('id', invoiceId)
    .is('deleted_at', null)
    .in('status', ['approved', 'sent'])
    .select('id').maybeSingle()

  if (error) {
    throw new HttpError(500, 'Mise à jour du statut d’envoi impossible.')
  }

  if (!data) {
    const { data: paid, error: readError } = await caller.from('invoices').select('id')
      .eq('id', invoiceId).eq('status', 'paid').is('deleted_at', null).maybeSingle()
    if (readError) throw new HttpError(500, 'Vérification du statut impossible.')
    if (paid) return { sentAt, sentBy: userId, sentChannel: channel, status: 'paid' }
    throw new HttpError(409, 'Le statut de la facture a changé.')
  }
  return { sentAt, sentBy: userId, sentChannel: channel }
}
