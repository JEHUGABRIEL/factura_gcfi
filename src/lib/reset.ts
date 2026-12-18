import { db } from '../db/db'
import { supabase } from './supabase'

/**
 * Réinitialisation de la base de démonstration.
 *
 * Les tables distantes sont vidées AVANT le local : si la RPC échoue (session
 * expirée, hors ligne, rôle non autorisé), le local reste intact au lieu de
 * voir les anciennes lignes revenir au prochain pull.
 */

export type ResetOutcome = {
  ok: boolean
  /** Lignes supprimées localement, par table. */
  local: { invoices: number; clients: number; products: number }
  /** `true` si Supabase était configuré et a bien été vidé. */
  remoteCleared: boolean
  message?: string
}

function supabaseConfigured(): boolean {
  return Boolean(
    import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY,
  )
}

/**
 * Vide les tables locales et distantes. La RPC `reset_demo_database` vérifie
 * côté serveur que l'appelant est un superadmin actif.
 */
export async function resetDemoDatabase(): Promise<ResetOutcome> {
  const local = { invoices: 0, clients: 0, products: 0 }
  const configured = supabaseConfigured()

  if (configured) {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return {
        ok: false,
        local,
        remoteCleared: false,
        message:
          'Hors ligne : la base Supabase ne peut pas être vidée. Rien n’a été effacé, sinon les anciennes lignes reviendraient à la prochaine synchronisation.',
      }
    }

    const { error } = await supabase.rpc('reset_demo_database')
    if (error) {
      return {
        ok: false,
        local,
        remoteCleared: false,
        message: `Réinitialisation distante impossible : ${error.message}. Aucune donnée locale n’a été effacée.`,
      }
    }
  }

  await db.transaction(
    'rw',
    [db.payments, db.invoices,
    db.clients,
    db.products,
    db.invoice_history,
    db.reminder_reads],
    async () => {
      local.invoices = await db.invoices.count()
      local.clients = await db.clients.count()
      local.products = await db.products.count()

      await db.payments.clear()
      await db.invoices.clear()
      await db.clients.clear()
      await db.products.clear()
      await db.invoice_history.clear()
      await db.reminder_reads.clear()
    },
  )

  return { ok: true, local, remoteCleared: configured }
}
