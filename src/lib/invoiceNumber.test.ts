import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildInvoiceNumber, nextSequenceFrom } from './invoiceNumber.ts'

test('numéro GCFI : compteur puis JJMM puis année sur deux chiffres', () => {
  assert.equal(buildInvoiceNumber(74, '2026-08-18'), 'N°74/1808/26-GCFI')
})

test('numéro GCFI : jour et mois toujours sur deux chiffres', () => {
  assert.equal(buildInvoiceNumber(1, '2027-01-05'), 'N°1/0501/27-GCFI')
  assert.equal(buildInvoiceNumber(105, '2026-12-31'), 'N°105/3112/26-GCFI')
})

test('compteur global : repart du plus grand numéro GCFI, proformas comprises', () => {
  const numbers = [
    'FAC-2026-0001',
    'N°9/1808/26-GCFI',
    'N°12/0109/26-GCFI',
    'N°3/0209/26-GCFI',
  ]

  assert.equal(nextSequenceFrom(numbers), 13)
})

test('compteur global : sans numéro GCFI, la série démarre à 1', () => {
  assert.equal(nextSequenceFrom(['FAC-2026-0001', 'FAC-2026-0002']), 1)
  assert.equal(nextSequenceFrom([]), 1)
})
