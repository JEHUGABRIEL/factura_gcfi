import type { Payment } from '../db/db'
import { db } from '../db/db'
import { syncPending } from '../lib/sync'
import { supabase } from '../lib/supabase'

type ReceiptResponse = { pdfBase64?: string; receiptNumber?: string }

async function ensurePaymentSynced(payment: Payment): Promise<void> {
  if (!payment.id) throw new Error('Paiement sans identifiant : reçu indisponible.')
  if (payment.syncStatus === 'synced') return
  const outcome = await syncPending()
  const fresh = await db.payments.get(payment.id)
  if (fresh?.syncStatus === 'synced') return
  if (!outcome.ok) throw new Error(outcome.message ?? 'Synchronisez le paiement avant de générer son reçu.')
  throw new Error('Le paiement n’est pas encore synchronisé. Réessayez dans quelques instants.')
}

/** Le reçu signé est toujours rendu par le serveur, qui seul accède à la signature et au cachet. */
export async function downloadPaymentReceipt(payment: Payment): Promise<string> {
  await ensurePaymentSynced(payment)
  const { data, error } = await supabase.functions.invoke<ReceiptResponse>('generate-payment-receipt', {
    body: { paymentId: payment.id },
  })
  if (error) {
    const context = (error as { context?: Response }).context
    if (context?.status === 401) throw new Error('Session expirée : reconnectez-vous pour télécharger le reçu.')
    if (context?.status === 403) throw new Error('Votre compte actif ne peut pas générer ce reçu.')
    throw new Error(error.message || 'Génération du reçu impossible.')
  }
  if (typeof data?.pdfBase64 !== 'string' || !data.pdfBase64 || typeof data.receiptNumber !== 'string') {
    throw new Error('Le serveur n’a pas renvoyé le reçu PDF attendu.')
  }
  const bytes = Uint8Array.from(atob(data.pdfBase64), character => character.charCodeAt(0))
  const blob = new Blob([bytes], { type: 'application/pdf' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${data.receiptNumber}.pdf`
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
  return data.receiptNumber
}
