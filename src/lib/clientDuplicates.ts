import type { Client } from '../db/db'

/**
 * Détection des doublons de clients (ticket 76).
 *
 * Deux règles, la première prioritaire pour le motif affiché :
 * 1. un numéro de téléphone normalisé n'appartient qu'à un seul client ;
 * 2. deux fiches ne peuvent pas porter le même nom normalisé.
 *
 * Les fiches supprimées (`deletedAt`) ne comptent jamais comme doublons.
 */
export function normalizeClientName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9 ]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Chiffres uniquement : « +236 72 72 72 08 » et « 72727208 » sont égaux. */
export function normalizeClientPhone(phone?: string): string {
  return (phone ?? '').replace(/[^0-9]/g, '')
}

export type DuplicateReason = 'phone' | 'name'

export type ClientDuplicate = {
  client: Client
  reason: DuplicateReason
}

export type ClientIdentity = {
  name: string
  phone?: string
}

/**
 * Retourne la fiche en conflit, ou `null`. `excludeId` sert à l'édition : le
 * client modifié ne doit pas se détecter lui-même.
 */
export function findClientDuplicate(
  candidate: ClientIdentity,
  clients: readonly Client[],
  excludeId?: string,
): ClientDuplicate | null {
  const name = normalizeClientName(candidate.name)
  const phone = normalizeClientPhone(candidate.phone)
  const active = clients.filter(
    (client) => !client.deletedAt && client.id !== excludeId,
  )

  if (phone) {
    const byPhone = active.find(
      (client) => normalizeClientPhone(client.phone) === phone,
    )
    if (byPhone) return { client: byPhone, reason: 'phone' }
  }

  if (!name) return null

  const byName = active.find(
    (client) => normalizeClientName(client.name) === name,
  )
  return byName ? { client: byName, reason: 'name' } : null
}

export type DuplicateGroup = {
  /** Identifiant stable du groupe (`phone:…` ou `name:…`). */
  key: string
  reason: DuplicateReason
  clients: Client[]
}

/**
 * Regroupe les fiches actives par téléphone puis par nom normalisé. Une même
 * fiche peut apparaître dans deux groupes : la fusion ignore simplement celles
 * qui sont déjà supprimées.
 */
export function groupClientDuplicates(
  clients: readonly Client[],
): DuplicateGroup[] {
  const active = clients.filter((client) => !client.deletedAt)
  const groups: DuplicateGroup[] = []

  const byPhone = new Map<string, Client[]>()
  for (const client of active) {
    const phone = normalizeClientPhone(client.phone)
    if (!phone) continue
    byPhone.set(phone, [...(byPhone.get(phone) ?? []), client])
  }
  for (const [phone, list] of byPhone) {
    if (list.length > 1) {
      groups.push({ key: `phone:${phone}`, reason: 'phone', clients: list })
    }
  }

  const byName = new Map<string, Client[]>()
  for (const client of active) {
    const name = normalizeClientName(client.name)
    if (!name) continue
    byName.set(name, [...(byName.get(name) ?? []), client])
  }
  for (const [name, list] of byName) {
    if (list.length > 1) {
      groups.push({ key: `name:${name}`, reason: 'name', clients: list })
    }
  }

  return groups
}

/** Le plus ancien `createdAt` : maître par défaut d'une fusion. */
export function oldestClient(clients: readonly Client[]): Client | undefined {
  return [...clients].sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0]
}
