import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Client } from '../db/db.ts'
import {
  DuplicateClientError,
  checkClientDuplicate,
  createClient,
} from './clients.ts'
import type { ClientStore } from './clients.ts'

/** Magasin minimal qui imite le contrat de `db.clients` (put + toArray). */
function memoryStore(initial: Client[] = []) {
  const rows = new Map<string, Client>(initial.map((client) => [client.id!, client]))

  const store: ClientStore = {
    async put(client) {
      if (!client.id) throw new Error('id manquant')
      rows.set(client.id, client)
      return client.id
    },
    async toArray() {
      return [...rows.values()]
    },
  }

  return { rows, store }
}

const existing: Client = {
  id: 'client-existant',
  name: 'KONAMNA Michel',
  phone: '72 72 72 08',
  createdAt: '2026-01-01T00:00:00.000Z',
  syncStatus: 'synced',
}

test('createClient écrit le client dans le store', async () => {
  const { rows, store } = memoryStore()

  const client = await createClient({ name: 'Bangui Telecom' }, store)

  assert.ok(client.id)
  assert.equal(client.name, 'Bangui Telecom')
  assert.equal(client.syncStatus, 'pending')
  assert.ok(client.createdAt)
  assert.equal(rows.get(client.id!)?.name, 'Bangui Telecom')
})

test('createClient force syncStatus à pending et nettoie les champs', async () => {
  const { store } = memoryStore()

  const client = await createClient(
    { name: '  GCFI  ', phone: ' 72 00 00 ', whatsappPhone: ' +236 75 00 00 00 ', email: '   ' },
    store,
  )

  assert.equal(client.name, 'GCFI')
  assert.equal(client.phone, '72 00 00')
  assert.equal(client.whatsappPhone, '+236 75 00 00 00')
  assert.equal(client.email, undefined)
  assert.equal(client.syncStatus, 'pending')
})

test('createClient refuse un nom vide', async () => {
  const { rows, store } = memoryStore()

  await assert.rejects(() => createClient({ name: '   ' }, store), {
    message: 'Le nom est requis.',
  })
  assert.equal(rows.size, 0)
})

test('une secrétaire ne peut pas créer un doublon', async () => {
  const { rows, store } = memoryStore([existing])

  await assert.rejects(
    createClient(
      { name: 'KONAMNA Michel', phone: '75 00 00 00' },
      store,
      { role: 'secretary' },
    ),
    (error: unknown) => {
      assert.ok(error instanceof DuplicateClientError)
      assert.equal(error.existing.id, 'client-existant')
      return true
    },
  )
  assert.equal(rows.size, 1)
})

test('une secrétaire ne peut pas forcer la création, même via l’API', async () => {
  const { rows, store } = memoryStore([existing])

  await assert.rejects(
    createClient(
      { name: 'KONAMNA Michel', phone: '72727208' },
      store,
      { role: 'secretary', force: true },
    ),
    DuplicateClientError,
  )
  assert.equal(rows.size, 1)
})

test('un administrateur peut forcer la création', async () => {
  const { rows, store } = memoryStore([existing])

  const created = await createClient(
    { name: 'KONAMNA Michel', phone: '72727208' },
    store,
    { role: 'admin', force: true },
  )

  assert.equal(created.name, 'KONAMNA Michel')
  assert.equal(rows.size, 2)
})

test('sans rôle, la dérogation est refusée', async () => {
  const { store } = memoryStore([existing])

  await assert.rejects(
    createClient(
      { name: 'KONAMNA Michel', phone: '72727208' },
      store,
      { force: true },
    ),
    DuplicateClientError,
  )
})

test('le contrôle d’édition ignore le client modifié', async () => {
  const { store } = memoryStore([existing])

  assert.equal(
    await checkClientDuplicate(
      { name: 'KONAMNA Michel', phone: '72727208' },
      store,
      'client-existant',
    ),
    null,
  )
})
