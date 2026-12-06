import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Invoice } from '../db/db.ts'
import {
  buildClientIdentity,
  clientName,
  documentLabel,
  formatShortDate,
  pdfFileName,
  taxSummary,
} from './document.ts'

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

test('identité client enregistré : snapshot recopié et clientId conservé', () => {
  const identite = buildClientIdentity({
    clientType: 'registered',
    walkin: { name: '', phone: '', nif: '' },
    registered: facture().clientSnapshot,
    createdAt: '2026-08-18T10:00:00.000Z',
  })

  assert.equal(identite.clientId, 'dddd4444-0000-4000-8000-000000000002')
  assert.equal(identite.clientSnapshot.name, 'SOCIÉTÉ KLÉBER')
  assert.equal(identite.walkinClient, undefined)
})

test('identité client de circonstance : snapshot construit, sans clientId', () => {
  const identite = buildClientIdentity({
    clientType: 'walkin',
    walkin: { name: '  KONAMNA Michel ', phone: ' 72727208 ', nif: '' },
    createdAt: '2026-08-18T10:00:00.000Z',
  })

  assert.equal(identite.clientId, undefined)
  assert.equal(identite.clientSnapshot.name, 'KONAMNA Michel')
  assert.equal(identite.clientSnapshot.phone, '72727208')
  assert.equal(identite.clientSnapshot.syncStatus, 'pending')
  assert.deepEqual(identite.walkinClient, {
    name: 'KONAMNA Michel',
    phone: '72727208',
    nif: undefined,
  })
  // Le nom saisi est celui qu'imprime le document.
  assert.equal(clientName(facture({ clientType: 'walkin', ...identite })), 'KONAMNA Michel')
})

test('nom du fichier PDF : les barres obliques deviennent des tirets', () => {
  assert.equal(pdfFileName('N°74/1808/26-GCFI'), 'N°74-1808-26-GCFI.pdf')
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

test('document 100 % HT : aucune ligne de TVA', () => {
  const resume = taxSummary(facture())

  assert.equal(resume.showsVat, false)
  assert.equal(resume.taxable, 200000)
  assert.equal(resume.total, 200000)
})

test('TVA 19 % : le document affiche la TVA et le total TTC', () => {
  const resume = taxSummary(
    facture({ vatRate: 19, vatAmount: 38000, total: 238000 }),
  )

  assert.equal(resume.showsVat, true)
  assert.equal(resume.taxable, 200000)
  assert.equal(resume.vatAmount, 38000)
  assert.equal(resume.total, 238000)
})

test('remise déduite du HT, TVA calculée après remise', () => {
  const resume = taxSummary(
    facture({
      discount: 20000,
      vatRate: 19,
      vatAmount: 34200,
      total: 214200,
    }),
  )

  assert.equal(resume.taxable, 180000)
  assert.equal(resume.total, 214200)
})

test('montant de TVA sans taux (donnée ancienne) : TVA affichée quand même', () => {
  assert.equal(taxSummary(facture({ vatAmount: 5000 })).showsVat, true)
})
