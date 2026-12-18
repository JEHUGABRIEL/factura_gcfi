import 'fake-indexeddb/auto'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { db, uuid } from '../db/db.ts'
import type { Invoice } from '../db/db.ts'
import { applyPayment, computeInvoiceStatus, getInvoiceBalance } from './payments.ts'

const actor = { id: uuid(), mayDelete: true }
async function scenario(status: Invoice['status'] = 'sent', documentType: Invoice['documentType'] = 'invoice') {
  const id = uuid()
  const invoice = { id, total: 100000, status, documentType } as Invoice
  await db.invoices.add(invoice)
  const pay = (amount: number) => applyPayment({ invoiceId: id, date: '2026-12-18', paymentMethod: 'Espèces', amount }, actor)
  const check = async (expected: Invoice['status'], balance: number) => {
    assert.equal((await db.invoices.get(id))?.status, expected)
    assert.equal(await getInvoiceBalance(id), balance)
  }
  return { id, invoice, pay, check }
}
test('Sans paiement, la facture reste envoyée', async () => {
  const { invoice, check } = await scenario()
  assert.equal(computeInvoiceStatus(invoice, 0), 'sent')
  await check('sent', 100000)
})
test('Acompte de 30 000 FCFA', async () => {
  const { pay, check } = await scenario()
  await pay(30000)
  await check('partial', 70000)
})
test('Deux versements soldent la facture', async () => {
  const { pay, check } = await scenario()
  await pay(30000)
  await pay(70000)
  await check('paid', 0)
})
test('Trop-perçu de 20 000 FCFA', async () => {
  const { pay, check } = await scenario()
  await pay(120000)
  await check('paid', -20000)
})
test('Suppression logique et retour au statut initial', async () => {
  for (const status of ['approved','sent'] as const) {
    const { id, pay, check } = await scenario(status)
    const first = await pay(30000)
    const last = await pay(70000)
    await assert.rejects(applyPayment(last, { ...actor, mayDelete: false }))
    await applyPayment(last, actor)
    await check('partial', 70000)
    await applyPayment(first, actor)
    await check(status, 100000)
    assert.equal(await db.invoice_history.where('invoiceId').equals(id).count(), 4)
  }
})
test('Une proforma conserve son statut après paiement', async () => {
  const { pay, check } = await scenario('approved','proforma')
  await pay(100000)
  await check('approved', 0)
})
