import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Client } from '../db/db'
import {
  findClientDuplicate,
  groupClientDuplicates,
  normalizeClientName,
  normalizeClientPhone,
  oldestClient,
} from './clientDuplicates.ts'

function client(overrides: Partial<Client> & { name: string }): Client {
  return {
    id: overrides.name.toLowerCase().replace(/\s+/g, '-'),
    phone: undefined,
    createdAt: '2026-01-01T00:00:00.000Z',
    syncStatus: 'synced',
    ...overrides,
  }
}

test('même nom + même téléphone : doublon', () => {
  const existing = client({ name: 'KONAMNA Michel', phone: '72 72 72 08' })
  const found = findClientDuplicate(
    { name: 'KONAMNA Michel', phone: '72727208' },
    [existing],
  )
  assert.equal(found?.client.id, existing.id)
  assert.equal(found?.reason, 'phone')
})

test('même nom + téléphones différents : doublon', () => {
  const existing = client({ name: 'KONAMNA Michel', phone: '72 72 72 08' })
  const found = findClientDuplicate(
    { name: 'KONAMNA Michel', phone: '75 00 00 00' },
    [existing],
  )
  assert.equal(found?.client.id, existing.id)
  assert.equal(found?.reason, 'name')
})

test('même téléphone + noms différents : doublon', () => {
  const existing = client({ name: 'KONAMNA Michel', phone: '72727208' })
  const found = findClientDuplicate(
    { name: 'Michel K.', phone: '72-72.72.08' },
    [existing],
  )
  assert.equal(found?.client.id, existing.id)
  assert.equal(found?.reason, 'phone')
})

test('même nom sans téléphone : doublon', () => {
  const existing = client({ name: 'Fondation SAEMOUL' })
  const found = findClientDuplicate({ name: 'Fondation SAEMOUL' }, [existing])
  assert.equal(found?.client.id, existing.id)
  assert.equal(found?.reason, 'name')
})

test('noms différents sans téléphone : création autorisée', () => {
  const existing = client({ name: 'Fondation SAEMOUL' })
  assert.equal(findClientDuplicate({ name: 'ASECNA' }, [existing]), null)
})

test('normalisation : N’Djamena et n’djamena sont le même nom', () => {
  assert.equal(normalizeClientName("N'Djamena"), normalizeClientName("n'djamena"))
  const existing = client({ name: "N'Djamena" })
  assert.ok(findClientDuplicate({ name: "n'djamena" }, [existing]))
})

test('normalisation : KONAMNA Michel et konamna michel sont le même nom', () => {
  assert.equal(
    normalizeClientName('KONAMNA Michel'),
    normalizeClientName('konamna michel'),
  )
  const existing = client({ name: 'KONAMNA Michel' })
  assert.ok(findClientDuplicate({ name: 'konamna michel' }, [existing]))
})

test('le client supprimé ne compte pas comme doublon', () => {
  const deleted = client({
    name: 'KONAMNA Michel',
    phone: '72727208',
    deletedAt: '2026-02-01T00:00:00.000Z',
  })
  assert.equal(
    findClientDuplicate({ name: 'KONAMNA Michel', phone: '72727208' }, [deleted]),
    null,
  )
})

test('l’édition ignore le client en cours de modification', () => {
  const existing = client({ name: 'KONAMNA Michel', phone: '72727208' })
  assert.equal(
    findClientDuplicate(
      { name: 'KONAMNA Michel', phone: '72727208' },
      [existing],
      existing.id,
    ),
    null,
  )
})

test('normalisation du téléphone : seuls les chiffres comptent', () => {
  assert.equal(normalizeClientPhone('+236 72-72.72.08'), '23672727208')
  assert.equal(normalizeClientPhone(undefined), '')
})

test('les groupes couvrent téléphone et nom, et ignorent les supprimés', () => {
  const clients = [
    client({ id: 'a', name: 'KONAMNA Michel', phone: '72727208' }),
    client({ id: 'b', name: 'Michel K.', phone: '72 72 72 08' }),
    client({ id: 'c', name: 'ASECNA', phone: '75000000' }),
    client({ id: 'd', name: 'ASECNA', phone: '75000001' }),
    client({
      id: 'e',
      name: 'KONAMNA Michel',
      phone: '72727208',
      deletedAt: '2026-03-01T00:00:00.000Z',
    }),
  ]

  const groups = groupClientDuplicates(clients)
  const phoneGroup = groups.find((group) => group.key === 'phone:72727208')
  assert.deepEqual(phoneGroup?.clients.map((item) => item.id), ['a', 'b'])

  const nameGroup = groups.find((group) => group.key === 'name:asecna')
  assert.deepEqual(nameGroup?.clients.map((item) => item.id), ['c', 'd'])

  // La fiche supprimée n'apparaît nulle part.
  assert.equal(
    groups.some((group) => group.clients.some((item) => item.id === 'e')),
    false,
  )
})

test('le maître par défaut est le plus ancien', () => {
  const oldest = client({ id: 'old', name: 'A', createdAt: '2025-01-01T00:00:00.000Z' })
  const recent = client({ id: 'new', name: 'A', createdAt: '2026-01-01T00:00:00.000Z' })
  assert.equal(oldestClient([recent, oldest])?.id, 'old')
})
