import { test } from 'node:test'
import assert from 'node:assert/strict'
import { formatAmount } from './format.ts'

test('montant FCFA : séparateur de milliers, montants élevés lisibles', () => {
  assert.equal(formatAmount(1300000), '1\u00a0300\u00a0000 FCFA')
  assert.equal(formatAmount(285000), '285\u00a0000 FCFA')
  assert.equal(formatAmount(0), '0 FCFA')
})
