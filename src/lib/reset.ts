import { db } from '../db/db'
import { supabase } from './supabase'

/**
 * Réinitialisation de la base de démonstration.
 *
 * Les tables distantes sont vidées AVANT le local : si le DELETE échoue
 * (session expirée, hors ligne), le local reste intact au lieu de voir les
 * anciennes lignes revenir au prochain pull.
 */

/** Ordre de suppression : factures d'abord, puis produits et clients. */
const REMOTE_TABLES = ['invoices', 'products', 'clients'] as const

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
 * Vide les tables locales et distantes. Utilise la session Supabase courante :
 * la RLS n'accorde le DELETE qu'aux utilisateurs authentifiés.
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

    for (const table of REMOTE_TABLES) {
      // PostgREST exige un filtre ; aucun identifiant n'est vide.
      const { error } = await supabase.from(table).delete().neq('id', '')
      if (error) {
        return {
          ok: false,
          local,
          remoteCleared: false,
          message: `Suppression distante impossible (${table}) : ${error.message}. Aucune donnée locale n’a été effacée.`,
        }
      }
    }
  }

  await db.transaction(
    'rw',
    db.invoices,
    db.clients,
    db.products,
    async () => {
      local.invoices = await db.invoices.count()
      local.clients = await db.clients.count()
      local.products = await db.products.count()

      await db.invoices.clear()
      await db.clients.clear()
      await db.products.clear()
    },
  )

  return { ok: true, local, remoteCleared: configured }
}
