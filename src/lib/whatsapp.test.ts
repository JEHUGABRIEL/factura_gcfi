import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  invoiceWhatsAppMessage,
  whatsappNumber,
  whatsappUrl,
} from './whatsapp.ts'
import { formatAmount } from './format.ts'
import type { Invoice } from '../db/db'

const invoice: Invoice = {
  id: 'invoice-1',
  number: 'N°12/1226/26-GCFI',
  remindersEnabled: false,
  documentType: 'invoice',
  clientType: 'registered',
  clientSnapshot: {
    name: 'Société Test',
    phone: '+236 72 72 72 08',
    createdAt: '2026-12-01T00:00:00.000Z',
    syncStatus: 'synced',
  },
  date: '2026-12-01',
  lines: [],
  subtotal: 1_300_000,
  discount: 0,
  vatAmount: 0,
  total: 1_300_000,
  status: 'approved',
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  syncStatus: 'pending',
}

test('whatsappNumber : numéro international conservé', () => {
  assert.equal(whatsappNumber('+236 72 72 72 08'), '23672727208')
  assert.equal(whatsappNumber('00236 72 72 72 08'), '23672727208')
})

test('whatsappNumber : numéro local complété par l’indicatif RCA', () => {
  assert.equal(whatsappNumber('72 72 72 08'), '23672727208')
  assert.equal(whatsappNumber('072727208'), '23672727208')
})

test('whatsappNumber : absent ou inexploitable', () => {
  assert.equal(whatsappNumber(undefined), null)
  assert.equal(whatsappNumber(''), null)
  assert.equal(whatsappNumber('abc'), null)
  assert.equal(whatsappNumber('123'), null)
})

test('invoiceWhatsAppMessage : client, numéro et montant', () => {
  const message = invoiceWhatsAppMessage(invoice)

  assert.match(message, /Bonjour Société Test/)
  assert.ok(message.includes(invoice.number))
  assert.ok(message.includes(formatAmount(invoice.total)))
})

test('whatsappUrl : lien wa.me encodé, ou null sans numéro', () => {
  const message = invoiceWhatsAppMessage(invoice)
  const url = whatsappUrl(invoice.clientSnapshot.phone, message)

  assert.ok(url?.startsWith('https://wa.me/23672727208?text='))
  assert.equal(url, `https://wa.me/23672727208?text=${encodeURIComponent(message)}`)
  assert.equal(whatsappUrl(undefined, message), null)
})
