import { uuid } from '../db/db.ts'
import type { Client } from '../db/db'
import { findClientDuplicate } from './clientDuplicates.ts'
import type { ClientDuplicate } from './clientDuplicates.ts'
import { canForceClientCreation } from './permissions.ts'
import type { UserRole } from './roles'

export type ClientInput = {
  name: string
  phone?: string
  whatsappPhone?: string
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
  toArray(): Promise<Client[]>
}

/** Doublon refusé : la fiche existante est portée par l'erreur (ticket 76). */
export class DuplicateClientError extends Error {
  readonly existing: Client
  readonly reason: ClientDuplicate['reason']

  constructor(duplicate: ClientDuplicate) {
    const phone = duplicate.client.phone ? ` (${duplicate.client.phone})` : ''
    super(`Un client similaire existe déjà : ${duplicate.client.name}${phone}.`)
    this.name = 'DuplicateClientError'
    this.existing = duplicate.client
    this.reason = duplicate.reason
  }
}

export type CreateClientOptions = {
  /** Rôle courant : seul un administrateur peut forcer un doublon. */
  role?: UserRole | null
  /** Dérogation explicite (bouton « Créer quand même »). */
  force?: boolean
  /** Client en cours d'édition, exclu de la recherche. */
  excludeId?: string
}


function trimmedOrUndefined(value: string | undefined): string | undefined {
  const trimmed = value?.trim()
  return trimmed ? trimmed : undefined
}

/** Doublon éventuel d'une saisie, sans écrire : utilisé aussi par l'édition. */
export async function checkClientDuplicate(
  input: Pick<ClientInput, 'name' | 'phone'>,
  store: Pick<ClientStore, 'toArray'>,
  excludeId?: string,
): Promise<ClientDuplicate | null> {
  const clients = await store.toArray()
  return findClientDuplicate(
    { name: input.name, phone: input.phone },
    clients,
    excludeId,
  )
}

/**
 * Crée un client et l'écrit immédiatement dans le store fourni (Dexie).
 * Point d'entrée unique pour la modale `/clients`, celle de `/invoices/new` et
 * l'édition : une seule écriture, toujours `syncStatus: 'pending'` pour que la
 * ligne soit poussée à la prochaine synchronisation.
 *
 * Un doublon (téléphone ou nom normalisé) lève `DuplicateClientError` ; la
 * dérogation `force` n'est acceptée que pour un administrateur, y compris
 * quand l'appel vient d'ailleurs que de l'interface.
 */
export async function createClient(
  input: ClientInput,
  store: ClientStore,
  options: CreateClientOptions = {},
): Promise<Client> {
  const name = input.name.trim()
  if (!name) throw new Error('Le nom est requis.')

  const duplicate = await checkClientDuplicate(
    { name, phone: input.phone },
    store,
    options.excludeId,
  )
  if (duplicate && !(options.force && canForceClientCreation(options.role))) {
    throw new DuplicateClientError(duplicate)
  }

  const client = buildNewClient(input)
  await store.put(client)
  return client
}

/** Construit une nouvelle fiche après validation de la saisie et des doublons. */
export function buildNewClient(input: ClientInput): Client {
  return {
    id: uuid(),
    name: input.name.trim(),
    phone: trimmedOrUndefined(input.phone),
    whatsappPhone: trimmedOrUndefined(input.whatsappPhone),
    email: trimmedOrUndefined(input.email),
    address: trimmedOrUndefined(input.address),
    nif: trimmedOrUndefined(input.nif),
    createdAt: new Date().toISOString(),
    syncStatus: 'pending',
  }
}
