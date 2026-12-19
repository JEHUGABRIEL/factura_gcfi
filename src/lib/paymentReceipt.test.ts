import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  calculateBalanceAfterPayment,
  paymentReceiptDefinition,
} from '../../supabase/functions/_shared/payment-receipt-pdf.ts'

test('reçu de paiement : le solde après un versement de 30 000 sur 100 000 est 70 000', () => {
  const balance = calculateBalanceAfterPayment(100000, [
    { id: 'payment-1', amount: 30000, date: '2026-12-19T09:00:00.000Z', created_at: '2026-12-19T09:00:00.000Z' },
  ], 'payment-1')
  assert.equal(balance, 70000)
})

test('modèle de reçu : numéro, paiement, montant en lettres et solde figurent au PDF', () => {
  const definition = paymentReceiptDefinition({
    receiptNumber: 'REC-2026-0001',
    invoiceNumber: 'N°12/1912/26-GCFI',
    invoiceReference: 'N°0012/D-GCFI/26',
    clientName: 'Client de recette',
    paymentId: 'payment-1',
    paymentAmount: 30000,
    paymentDate: '2026-12-19T09:00:00.000Z',
    paymentMethod: 'Espèces',
    paymentReference: 'TX-30000',
    balanceAfter: 70000,
  }, { signature: 'c2lnbmF0dXJl', cachet: 'Y2FjaGV0' })
  const renderedText = JSON.stringify(definition)
  assert.match(renderedText, /REC-2026-0001/)
  assert.match(renderedText, /N°0012\/D-GCFI\/26/)
  assert.match(renderedText, /Client de recette/)
  assert.match(renderedText, /trente mille/)
  assert.match(renderedText, /70\u00a0000 FCFA/)
})
