import 'fake-indexeddb/auto'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { db } from '../db/db.ts'
import type { Invoice } from '../db/db.ts'
import {
  buildInvoiceReference,
  generateInvoiceReference,
  nextReferenceSequence,
  parseInvoiceReference,
} from './references.ts'

function invoice(number: string, reference?: string): Invoice {
  return {
    id: number,
    number,
    documentType: 'invoice',
    clientType: 'registered',
    clientSnapshot: {
      name: 'Client test',
      createdAt: '2026-12-12',
      syncStatus: 'pending',
    },
    reference,
    date: '2026-12-12',
    remindersEnabled: false,
    lines: [],
    subtotal: 0,
    discount: 0,
    vatAmount: 0,
    total: 0,
    status: 'draft',
    createdAt: '2026-12-12',
    updatedAt: '2026-12-12',
    syncStatus: 'pending',
  }
}

test('format de la référence : compteur sur 4 chiffres et année sur 2', () => {
  assert.equal(buildInvoiceReference(74, 2026), 'N°0074/D-GCFI/26')
  assert.equal(buildInvoiceReference(1, 2026), 'N°0001/D-GCFI/26')
  assert.equal(buildInvoiceReference(1, 2027), 'N°0001/D-GCFI/27')
  assert.deepEqual(parseInvoiceReference('N°0074/D-GCFI/26'), {
    sequence: 74,
    year: 2026,
  })
  assert.equal(parseInvoiceReference('N°74/1808/26-GCFI'), null)
})

test('compteur annuel : plus haute référence de l’année, autres séries ignorées', () => {
  const references = [
    'N°0042/D-GCFI/26',
    'FAC-2026-0001',
    'N°0010/D-GCFI/26',
    'N°0099/D-GCFI/25',
  ]

  assert.equal(nextReferenceSequence(references, 2026), 43)
  assert.equal(nextReferenceSequence(references, 2027), 1)
})

test('génération : 0001, 0002 puis 0003 pour trois factures de la même année', async () => {
  await db.open()

  const references: string[] = []
  for (const number of ['N°1/1212/26-GCFI', 'N°2/1212/26-GCFI', 'N°3/1212/26-GCFI']) {
    const reference = await generateInvoiceReference(2026)
    references.push(reference)
    await db.invoices.add(invoice(number, reference))
  }

  assert.deepEqual(references, [
    'N°0001/D-GCFI/26',
    'N°0002/D-GCFI/26',
    'N°0003/D-GCFI/26',
  ])

  await db.delete()
})

test('génération : le compteur repart à 0001 en janvier suivant', async () => {
  await db.open()
  await db.invoices.add(invoice('N°74/1808/26-GCFI', 'N°0074/D-GCFI/26'))

  assert.equal(await generateInvoiceReference(2027), 'N°0001/D-GCFI/27')

  await db.delete()
})

test('génération : une référence déjà prise est sautée', async () => {
  await db.open()
  await db.invoices.add(invoice('N°1/1212/26-GCFI', 'N°0001/D-GCFI/26'))

  assert.equal(await generateInvoiceReference(2026), 'N°0002/D-GCFI/26')

  await db.delete()
})
