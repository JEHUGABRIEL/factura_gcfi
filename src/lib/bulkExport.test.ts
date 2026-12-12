import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Invoice } from '../db/db.ts'
import {
  bulkCsvFileName,
  bulkPdfFileName,
  invoicesToCsv,
} from './bulkExport.ts'

function document(extra: Partial<Invoice> = {}): Invoice {
  return {
    id: 'aaaa1111-0000-4000-8000-000000000001',
    number: 'N°1/1808/26-GCFI',
    remindersEnabled: false,
    documentType: 'invoice',
    clientType: 'registered',
    clientSnapshot: {
      name: 'SOCIÉTÉ KLÉBER',
      createdAt: '2026-01-10T08:00:00.000Z',
      syncStatus: 'synced',
    },
    date: '2026-08-18',
    lines: [
      {
        description: 'Abonnement internet',
        quantity: 1,
        unitPrice: 85000,
        total: 85000,
      },
    ],
    subtotal: 85000,
    discount: 5000,
    vatRate: 0,
    vatAmount: 0,
    total: 80000,
    status: 'sent',
    createdAt: '2026-08-18T09:00:00.000Z',
    updatedAt: '2026-08-18T09:00:00.000Z',
    syncStatus: 'pending',
    ...extra,
  }
}

test('export groupé : noms de fichiers horodatés', () => {
  const date = new Date(2026, 7, 18)

  assert.equal(bulkPdfFileName(date), 'GCFI-factures-2026-08-18.pdf')
  assert.equal(bulkCsvFileName(date), 'GCFI-factures-2026-08-18.csv')
})

test('export CSV : en-têtes, montant HT et séparateur point-virgule', () => {
  const csv = invoicesToCsv([document()])
  const lines = csv.replace(/^\uFEFF/, '').split('\r\n')

  assert.equal(
    lines[0],
    'Numéro;Date;Client;Objet;Montant HT;Statut',
  )
  assert.equal(lines[1], 'N°1/1808/26-GCFI;18/08/2026;SOCIÉTÉ KLÉBER;;80000;Envoyée')
})

test('export CSV : guillemets et points-virgules échappés', () => {
  const csv = invoicesToCsv([
    document({
      clientSnapshot: {
        name: 'DUPONT; "Le Grand"',
        createdAt: '2026-01-10T08:00:00.000Z',
        syncStatus: 'synced',
      },
      objectLabel: 'Ligne 1\nLigne 2',
    }),
  ])

  assert.match(csv, /"DUPONT; ""Le Grand"""/)
  assert.match(csv, /"Ligne 1\nLigne 2"/)
})
