import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Invoice } from '../db/db.ts'
import { dashboardMetrics } from './dashboard.ts'

function document(extra: Partial<Invoice> = {}): Invoice {
  return {
    id: 'aaaa1111-0000-4000-8000-000000000001',
    number: 'N°1/1808/26-GCFI',
    documentType: 'invoice',
    clientType: 'registered',
    clientSnapshot: {
      name: 'SOCIÉTÉ KLÉBER',
      createdAt: '2026-01-10T08:00:00.000Z',
      syncStatus: 'synced',
    },
    date: '2026-08-18',
    lines: [
      { description: 'Kit starlink', quantity: 1, unitPrice: 200000, total: 200000 },
    ],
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

const AOUT = new Date(2026, 7, 18)

test('CA du mois : seules les factures payées du mois comptent', () => {
  const metrics = dashboardMetrics(
    [
      document({ status: 'paid', total: 1300000 }),
      // Payée mais le mois précédent : hors CA du mois.
      document({ status: 'paid', total: 500000, date: '2026-07-31' }),
      // Proforma payée : un devis ne fait pas de chiffre d'affaires.
      document({ documentType: 'proforma', status: 'paid', total: 900000 }),
      document({ status: 'sent', total: 200000 }),
    ],
    AOUT,
  )

  assert.equal(metrics.revenue, 1300000)
})

test('impayés : seules les factures envoyées ou partielles comptent', () => {
  const metrics = dashboardMetrics(
    [
      document({ status: 'sent', total: 200000 }),
      document({ status: 'partial', total: 300000 }),
      document({ documentType: 'proforma', status: 'sent', total: 700000 }),
      document({ status: 'paid', total: 100000 }),
      document({ status: 'draft', total: 50000 }),
    ],
    AOUT,
  )

  assert.equal(metrics.unpaid, 500000)
})

test('compteurs : factures en cours et proformas en attente sont distincts', () => {
  const metrics = dashboardMetrics(
    [
      document({ status: 'draft' }),
      document({ status: 'sent' }),
      document({ status: 'partial' }),
      document({ status: 'paid' }),
      document({ status: 'cancelled' }),
      document({ documentType: 'proforma', status: 'sent' }),
      document({ documentType: 'proforma', status: 'draft' }),
      document({ documentType: 'proforma', status: 'converted' }),
      document({ documentType: 'proforma', status: 'cancelled' }),
    ],
    AOUT,
  )

  assert.equal(metrics.openInvoices, 3)
  assert.equal(metrics.pendingProformas, 2)
  assert.equal(metrics.totalInvoices, 5)
})

test('documents supprimés et factures sans documentType', () => {
  const metrics = dashboardMetrics(
    [
      document({ status: 'sent', total: 100000, deletedAt: '2026-08-19T09:00:00.000Z' }),
      // Document antérieur au modèle GCFI : c'est une facture.
      document({
        status: 'sent',
        total: 400000,
        documentType: undefined as unknown as Invoice['documentType'],
      }),
    ],
    AOUT,
  )

  assert.equal(metrics.openInvoices, 1)
  assert.equal(metrics.totalInvoices, 1)
  assert.equal(metrics.unpaid, 400000)
})
