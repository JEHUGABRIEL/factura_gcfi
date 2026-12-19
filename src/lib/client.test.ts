import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Invoice } from '../db/db.ts'
import type { Payment } from '../db/db.ts'
import { clientMetrics } from './client.ts'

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
        description: 'Kit starlink',
        quantity: 1,
        unitPrice: 200000,
        total: 200000,
      },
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

test('client : CA facturé hors proformas, annulations et suppressions', () => {
  const metrics = clientMetrics([
    document({ status: 'paid', total: 500000 }),
    document({ status: 'sent', total: 200000 }),
    document({ status: 'cancelled', total: 900000 }),
    document({ documentType: 'proforma', status: 'sent', total: 700000 }),
    document({ status: 'sent', total: 400000, deletedAt: '2026-08-19T09:00:00.000Z' }),
  ])

  assert.equal(metrics.billed, 700000)
})

test('client : impayés limités aux factures envoyées ou partielles', () => {
  const metrics = clientMetrics([
    document({ status: 'sent', total: 200000 }),
    document({ status: 'partial', total: 300000 }),
    document({ documentType: 'proforma', status: 'sent', total: 700000 }),
    document({ status: 'paid', total: 100000 }),
    document({ status: 'draft', total: 50000 }),
    document({ status: 'cancelled', total: 60000 }),
  ])

  assert.equal(metrics.unpaid, 500000)
})

test('client : compteurs de factures et de proformas', () => {
  const metrics = clientMetrics([
    document({ status: 'draft' }),
    document({ status: 'paid' }),
    document({ documentType: 'proforma', status: 'sent' }),
    document({ documentType: 'proforma', status: 'converted' }),
  ])

  assert.equal(metrics.invoiceCount, 2)
  assert.equal(metrics.proformaCount, 2)
})

test('client : total payé et solde calculés depuis les paiements non supprimés', () => {
  const invoices = [
    document({ id: 'invoice-a', total: 100000, status: 'partial' }),
    document({ id: 'invoice-b', total: 50000, status: 'sent' }),
  ]
  const payments: Payment[] = [
    { id: 'payment-a', invoiceId: 'invoice-a', amount: 30000, date: '2026-12-01', paymentMethod: 'Espèces', createdAt: '', updatedAt: '', syncStatus: 'synced' },
    { id: 'payment-deleted', invoiceId: 'invoice-b', amount: 10000, date: '2026-12-01', paymentMethod: 'Espèces', createdAt: '', updatedAt: '', syncStatus: 'synced', deletedAt: '2026-12-02' },
  ]

  const metrics = clientMetrics(invoices, payments)
  assert.equal(metrics.billed, 150000)
  assert.equal(metrics.paid, 30000)
  assert.equal(metrics.unpaid, 120000)
})
