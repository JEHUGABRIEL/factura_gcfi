import { test } from 'node:test'
import assert from 'node:assert/strict'
import { canTransitionStatus } from './invoiceTransitions.ts'
import type { InvoiceStatus } from '../db/db'
import type { UserRole } from './roles.ts'

const ROLES: (UserRole | null | undefined)[] = [
  'secretary',
  'admin',
  'superadmin',
  null,
  undefined,
]

test('draft → sent est impossible : il faut passer par l’approbation', () => {
  for (const role of ROLES) {
    assert.equal(canTransitionStatus('draft', 'sent', role), false, String(role))
    assert.equal(canTransitionStatus('ready', 'sent', role), false, String(role))
  }
})

test('la secrétaire peut terminer une facture puis la soumettre pour envoi', () => {
  assert.equal(canTransitionStatus('draft', 'ready', 'secretary'), true)
  assert.equal(canTransitionStatus('ready', 'pending_approval', 'secretary'), true)
  assert.equal(canTransitionStatus('draft', 'pending_approval', 'secretary'), false)
  for (const to of ['approved', 'rejected', 'paid', 'partial', 'cancelled'] as const) {
    assert.equal(canTransitionStatus('draft', to, 'secretary'), false, to)
  }
  assert.equal(
    canTransitionStatus('pending_approval', 'approved', 'secretary'),
    false,
  )
  assert.equal(canTransitionStatus('sent', 'paid', 'secretary'), false)
})

test('les administrateurs décident après approbation', () => {
  assert.equal(canTransitionStatus('pending_approval', 'approved', 'admin'), true)
  assert.equal(canTransitionStatus('pending_approval', 'rejected', 'superadmin'), true)
  assert.equal(canTransitionStatus('rejected', 'draft', 'admin'), true)
  assert.equal(canTransitionStatus('sent', 'paid', 'admin'), true)
  assert.equal(canTransitionStatus('approved', 'sent', 'admin'), false)
})

test('une correction administrative rend un document rejeté prêt pour une nouvelle soumission', () => {
  assert.equal(canTransitionStatus('rejected', 'ready', 'admin'), true)
  assert.equal(canTransitionStatus('rejected', 'ready', 'superadmin'), true)
  assert.equal(canTransitionStatus('rejected', 'ready', 'secretary'), false)
  assert.equal(canTransitionStatus('rejected', 'approved', 'admin'), false)
})

test('sans rôle, aucune transition ; un statut inchangé reste permis', () => {
  assert.equal(canTransitionStatus('draft', 'pending_approval', null), false)
  assert.equal(canTransitionStatus('draft', 'pending_approval', undefined), false)
  assert.equal(canTransitionStatus('sent', 'sent', null), true)

  const statuses: InvoiceStatus[] = [
    'draft',
    'ready',
    'pending_approval',
    'approved',
    'rejected',
    'sent',
    'paid',
    'partial',
    'cancelled',
    'converted',
  ]
  for (const status of statuses) {
    assert.equal(canTransitionStatus(status, status, 'secretary'), true, status)
  }
})
