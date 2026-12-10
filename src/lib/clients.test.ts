import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Client } from '../db/db.ts'
import { createClient } from './clients.ts'
import type { ClientStore } from './clients.ts'

/** Magasin minimal qui imite le contrat de `db.clients.put`. */
function memoryStore() {
  const rows = new Map<string, Client>()

  const store: ClientStore = {
    async put(client) {
      if (!client.id) throw new Error('id manquant')
      rows.set(client.id, client)
      return client.id
    },
  }

  return { rows, store }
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
    { name: '  GCFI  ', phone: ' 72 00 00 ', email: '   ' },
    store,
  )

  assert.equal(client.name, 'GCFI')
  assert.equal(client.phone, '72 00 00')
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
