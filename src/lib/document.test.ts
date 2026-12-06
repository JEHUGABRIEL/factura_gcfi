import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Invoice } from '../db/db.ts'
import { clientName, documentLabel, formatShortDate } from './document.ts'

function facture(extra: Partial<Invoice> = {}): Invoice {
  return {
    id: 'cccc3333-0000-4000-8000-000000000001',
    number: 'N°74/1808/26-GCFI',
    documentType: 'invoice',
    clientType: 'registered',
    clientId: 'dddd4444-0000-4000-8000-000000000002',
    clientSnapshot: {
      id: 'dddd4444-0000-4000-8000-000000000002',
      name: 'SOCIÉTÉ KLÉBER',
      createdAt: '2026-01-10T08:00:00.000Z',
      syncStatus: 'synced',
    },
    date: '2026-08-18',
    lines: [{ description: 'Kit starlink', quantity: 1, unitPrice: 200000, total: 200000 }],
    subtotal: 200000,
    discount: 0,
    vatRate: 0,
    vatAmount: 0,
    total: 200000,
    status: 'sent',
    createdAt: '2026-08-18T09:00:00.000Z',
    updatedAt: '2026-08-18T09:00:00.000Z',
    syncStatus: 'pending',
    ...extra,
  }
}

test('client: une fiche enregistrée imprime le snapshot', () => {
  assert.equal(clientName(facture()), 'SOCIÉTÉ KLÉBER')
})

test('client de circonstance : le nom saisi remplace le snapshot', () => {
  const walkin = facture({
    clientType: 'walkin',
    clientId: undefined,
    walkinClient: { name: 'KONAMNA Michel', phone: '72727208' },
  })

  assert.equal(clientName(walkin), 'KONAMNA Michel')
})

test('client de circonstance sans nom saisi : repli sur le snapshot', () => {
  assert.equal(clientName(facture({ clientType: 'walkin' })), 'SOCIÉTÉ KLÉBER')
})

test('date JJ/MM/AA', () => {
  assert.equal(formatShortDate('2026-08-18'), '18/08/26')
  assert.equal(formatShortDate('2026-01-05'), '05/01/26')
  assert.equal(formatShortDate(undefined), '—')
})

test('titre du document selon le type', () => {
  assert.equal(documentLabel(facture()), 'FACTURE')
  assert.equal(documentLabel(facture({ documentType: 'proforma' })), 'PROFORMA')
})
