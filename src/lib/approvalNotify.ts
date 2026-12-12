import { supabase } from './supabase'

export type ApprovalEvent = 'submitted' | 'approved' | 'rejected'

/**
 * Demande l'envoi des emails du circuit de validation (Edge Function
 * `notify-approval`). L'appel ne doit jamais faire échouer la décision
 * métier : elle est déjà enregistrée en local, et une absence de réseau ou de
 * SMTP configuré est simplement signalée en console.
 */
export async function notifyApproval(
  invoiceId: string,
  event: ApprovalEvent,
): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return

  try {
    const { error } = await supabase.functions.invoke('notify-approval', {
      body: { invoiceId, event },
    })

    if (error) {
      console.warn('Notification d’approbation non envoyée :', error.message)
    }
  } catch (error) {
    console.warn('Notification d’approbation non envoyée :', error)
  }
}
