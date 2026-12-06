import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Invoice } from '../db/db.ts'
import { remoteDeletionPatch } from './syncMerge.ts'

function facture(extra: Partial<Invoice> = {}): Invoice {
  return {
    id: 'aaaa1111-0000-4000-8000-000000000001',
    number: 'N°42/0112/26-GCFI',
    documentType: 'invoice',
    clientType: 'registered',
    clientId: 'bbbb2222-0000-4000-8000-000000000002',
    clientSnapshot: {
      id: 'bbbb2222-0000-4000-8000-000000000002',
      name: 'Société Kléber',
      createdAt: '2026-01-10T08:00:00.000Z',
      syncStatus: 'synced',
    },
    date: '2026-12-01',
    lines: [{ description: 'Prestation conseil', quantity: 1, unitPrice: 87500, total: 87500 }],
    subtotal: 87500,
    discount: 0,
    vatRate: 19,
    vatAmount: 16625,
    total: 104125,
    status: 'sent',
    createdAt: '2026-12-01T09:00:00.000Z',
    updatedAt: '2026-12-01T09:00:00.000Z',
    syncStatus: 'pending',
    ...extra,
  }
}

const deletedAtDistant = '2026-12-06T09:30:00.000Z'

test('pull : une suppression distante est propagée à la facture locale pending', () => {
  const locale = facture()
  const patch = remoteDeletionPatch(locale, deletedAtDistant)

  assert.ok(patch, 'la suppression distante doit produire une écriture locale')
  const apresPull = { ...locale, ...patch }

  assert.equal(apresPull.deletedAt, deletedAtDistant)
  assert.equal(apresPull.syncStatus, 'synced')
  // Le reste de la facture est intact : seule la suppression a été reportée.
  assert.equal(apresPull.number, 'N°42/0112/26-GCFI')
  assert.equal(apresPull.total, 104125)
  assert.equal(apresPull.lines.length, 1)
})

test('pull : une facture déjà supprimée en local n’est pas écrasée (local prioritaire)', () => {
  const deletedAtLocal = '2026-12-05T08:00:00.000Z'
  const locale = facture({ deletedAt: deletedAtLocal })

  assert.equal(remoteDeletionPatch(locale, deletedAtDistant), null)
  // La ligne reste telle quelle : sa propre suppression partira au prochain push.
  assert.equal(locale.deletedAt, deletedAtLocal)
  assert.equal(locale.syncStatus, 'pending')
})
