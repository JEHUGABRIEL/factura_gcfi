import type { Client } from '../db/db'

export type ClientInput = {
  name: string
  phone?: string
  email?: string
  address?: string
  nif?: string
}

/**
 * Table minimale attendue par `createClient` : la table Dexie `db.clients` en
 * production, un magasin en mémoire dans les tests (`node:test` n'a pas
 * d'IndexedDB). Le module n'importe donc `db` que comme type.
 */
export type ClientStore = {
  put(client: Client): Promise<unknown>
}

function newId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return Math.random().toString(36).slice(2) + Date.now().toString(36)
}

function trimmedOrUndefined(value: string | undefined): string | undefined {
  const trimmed = value?.trim()
  return trimmed ? trimmed : undefined
}

/**
 * Crée un client et l'écrit immédiatement dans le store fourni (Dexie).
 * Point d'entrée unique pour la modale `/clients`, celle de `/invoices/new` et
 * l'édition : une seule écriture, toujours `syncStatus: 'pending'` pour que la
 * ligne soit poussée à la prochaine synchronisation.
 */
export async function createClient(
  input: ClientInput,
  store: ClientStore,
): Promise<Client> {
  const name = input.name.trim()
  if (!name) throw new Error('Le nom est requis.')

  const client: Client = {
    id: newId(),
    name,
    phone: trimmedOrUndefined(input.phone),
    email: trimmedOrUndefined(input.email),
    address: trimmedOrUndefined(input.address),
    nif: trimmedOrUndefined(input.nif),
    createdAt: new Date().toISOString(),
    syncStatus: 'pending',
  }

  await store.put(client)
  return client
}
