import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Client } from '../db/db'
import { mergeClients } from './clientMerge.ts'
import type { MergeStore } from './clientMerge.ts'

function client(id: string, name: string, createdAt: string): Client {
  return { id, name, createdAt, syncStatus: 'synced' }
}

function memoryMergeStore(invoicesByClient: Record<string, string[]>): MergeStore & {
  invoices: { id: string; clientId: string }[]
  clients: Map<string, Partial<Client>>
  logs: { invoiceId: string; changes: Record<string, unknown> }[]
} {
  const invoices = Object.entries(invoicesByClient).flatMap(([clientId, ids]) =>
    ids.map((id) => ({ id, clientId })),
  )
  const clients = new Map<string, Partial<Client>>()
  const logs: { invoiceId: string; changes: Record<string, unknown> }[] = []

  return {
    invoices,
    clients,
    logs,
    invoicesForClient: async (clientId) =>
      invoices.filter((invoice) => invoice.clientId === clientId),
    updateInvoiceClient: async (invoiceId, clientId) => {
      const invoice = invoices.find((item) => item.id === invoiceId)
      if (invoice) invoice.clientId = clientId
    },
    updateClient: async (clientId, changes) => {
      clients.set(clientId, changes)
    },
    logMerge: async (invoiceId, changes) => {
      logs.push({ invoiceId, changes })
    },
  }
}

test('fusion : 3 + 3 factures passent sur le maître, l’autre fiche est supprimée', async () => {
  const master = client('maitre', 'KONAMNA Michel', '2025-01-01T00:00:00.000Z')
  const duplicate = client('doublon', 'konamna michel', '2026-01-01T00:00:00.000Z')
  const store = memoryMergeStore({
    maitre: ['f1', 'f2', 'f3'],
    doublon: ['f4', 'f5', 'f6'],
  })

  const result = await mergeClients(master, [duplicate], store)

  assert.deepEqual(result, {
    masterId: 'maitre',
    mergedClients: 1,
    movedInvoices: 3,
  })
  assert.equal(
    store.invoices.filter((invoice) => invoice.clientId === 'maitre').length,
    6,
  )
  assert.equal(store.invoices.some((invoice) => invoice.clientId === 'doublon'), false)

  const changes = store.clients.get('doublon')
  assert.ok(changes?.deletedAt)
  assert.equal(changes?.syncStatus, 'pending')

  assert.equal(store.logs.length, 3)
  assert.deepEqual(store.logs[0].changes, {
    mergedFrom: 'doublon',
    mergedTo: 'maitre',
  })
})

test('fusion : une fiche déjà supprimée est ignorée', async () => {
  const master = client('maitre', 'A', '2025-01-01T00:00:00.000Z')
  const gone = {
    ...client('gone', 'A', '2026-01-01T00:00:00.000Z'),
    deletedAt: '2026-02-01T00:00:00.000Z',
  }
  const store = memoryMergeStore({ maitre: [], gone: ['f1'] })

  const result = await mergeClients(master, [gone], store)
  assert.equal(result.mergedClients, 0)
  assert.equal(result.movedInvoices, 0)
  assert.equal(store.invoices[0].clientId, 'gone')
})

test('fusion : le maître ne se fusionne pas avec lui-même', async () => {
  const master = client('maitre', 'A', '2025-01-01T00:00:00.000Z')
  const store = memoryMergeStore({ maitre: ['f1'] })

  const result = await mergeClients(master, [master], store)
  assert.equal(result.mergedClients, 0)
  assert.equal(result.movedInvoices, 0)
})
