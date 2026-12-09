import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  formatAmount,
  formatCompactAmount,
  formatDateTime,
} from './format.ts'

test('montant FCFA : séparateur de milliers, montants élevés lisibles', () => {
  assert.equal(formatAmount(1300000), '1\u00a0300\u00a0000 FCFA')
  assert.equal(formatAmount(285000), '285\u00a0000 FCFA')
  assert.equal(formatAmount(0), '0 FCFA')
})

test('montants compacts : k et M pour les axes', () => {
  assert.equal(formatCompactAmount(0), '0')
  assert.equal(formatCompactAmount(999), '999')
  assert.equal(formatCompactAmount(500000), '500k')
  assert.equal(formatCompactAmount(1500000), '1,5M')
  assert.equal(formatCompactAmount(1000000), '1M')
})

test('horodatage : JJ/MM/AAAA à HH:mm en heure locale', () => {
  assert.equal(formatDateTime('2026-12-08T14:05:00'), '08/12/2026 à 14:05')
  assert.equal(formatDateTime(undefined), '—')
})
