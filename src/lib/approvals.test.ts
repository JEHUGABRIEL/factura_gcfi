import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pendingApprovals, requesterEmail } from './approvals.ts'
import type { Invoice, InvoiceHistory } from '../db/db'

function invoice(
  overrides: Partial<Invoice> & Pick<Invoice, 'status'>,
): Invoice {
  return {
    number: 'N°1/1226/26-GCFI',
    remindersEnabled: false,
    documentType: 'invoice',
    clientType: 'registered',
    clientSnapshot: {
      name: 'Client',
      createdAt: '2026-12-01T00:00:00.000Z',
      syncStatus: 'synced',
    },
    date: '2026-12-01',
    lines: [],
    subtotal: 0,
    discount: 0,
    vatAmount: 0,
    total: 0,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    syncStatus: 'pending',
    ...overrides,
  }
}

function history(
  overrides: Partial<InvoiceHistory> & Pick<InvoiceHistory, 'action'>,
): InvoiceHistory {
  return {
    remoteId: 'entry',
    invoiceId: 'invoice-1',
    timestamp: '2026-12-01T10:00:00.000Z',
    syncStatus: 'pending',
    ...overrides,
  }
}

test('pendingApprovals : garde les demandes en attente, les plus anciennes d’abord', () => {
  const list = pendingApprovals([
    invoice({
      status: 'pending_approval',
      approvalRequestedAt: '2026-12-03T09:00:00.000Z',
    }),
    invoice({
      status: 'pending_approval',
      approvalRequestedAt: '2026-12-02T09:00:00.000Z',
    }),
    invoice({ status: 'approved' }),
    invoice({ status: 'draft' }),
    invoice({
      status: 'pending_approval',
      approvalRequestedAt: '2026-12-01T09:00:00.000Z',
      deletedAt: '2026-12-04T09:00:00.000Z',
    }),
  ])

  assert.deepEqual(
    list.map((item) => item.approvalRequestedAt),
    ['2026-12-02T09:00:00.000Z', '2026-12-03T09:00:00.000Z'],
  )
})

test('requesterEmail : lit l’auteur de la dernière soumission', () => {
  const entries = [
    history({
      action: 'status_changed',
      timestamp: '2026-12-01T08:00:00.000Z',
      userEmail: 'ancienne@example.com',
      changes: { status: { before: 'draft', after: 'pending_approval' } },
    }),
    history({
      action: 'status_changed',
      timestamp: '2026-12-02T08:00:00.000Z',
      userEmail: 'secretaire@example.com',
      changes: { status: { before: 'draft', after: 'pending_approval' } },
    }),
    history({
      action: 'status_changed',
      timestamp: '2026-12-03T08:00:00.000Z',
      userEmail: 'admin@example.com',
      changes: { status: { before: 'pending_approval', after: 'approved' } },
    }),
  ]

  assert.equal(requesterEmail(entries), 'secretaire@example.com')
})

test('requesterEmail : null sans soumission identifiable', () => {
  assert.equal(requesterEmail([]), null)
  assert.equal(
    requesterEmail([
      history({ action: 'created', userEmail: 'secretaire@example.com' }),
      history({
        action: 'status_changed',
        changes: { status: { before: 'draft', after: 'sent' } },
        userEmail: 'secretaire@example.com',
      }),
    ]),
    null,
  )
})
