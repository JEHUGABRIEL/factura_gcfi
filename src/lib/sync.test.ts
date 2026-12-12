import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Invoice, InvoiceHistory } from '../db/db.ts'
import {
  historyPullCandidates,
  invoiceHistoryFromRow,
  remoteDeletionPatch,
} from './syncMerge.ts'
import type { RemoteHistoryRow } from './syncMerge.ts'

function facture(extra: Partial<Invoice> = {}): Invoice {
  return {
    id: 'aaaa1111-0000-4000-8000-000000000001',
    number: 'N°42/0112/26-GCFI',
    remindersEnabled: false,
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

function entreeJournal(extra: Partial<InvoiceHistory> = {}): InvoiceHistory {
  return {
    remoteId: 'dddd4444-0000-4000-8000-000000000004',
    invoiceId: 'aaaa1111-0000-4000-8000-000000000001',
    action: 'updated',
    timestamp: '2026-12-08T18:25:01.044Z',
    userId: 'cccc3333-0000-4000-8000-000000000003',
    userEmail: 'admin@gcfi.cf',
    changes: { total: { before: 87500, after: 104125 } },
    syncStatus: 'pending',
    ...extra,
  }
}

function ligneDistante(extra: Partial<RemoteHistoryRow> = {}): RemoteHistoryRow {
  return {
    entry_id: 'dddd4444-0000-4000-8000-000000000004',
    invoice_id: 'aaaa1111-0000-4000-8000-000000000001',
    action: 'updated',
    timestamp: '2026-12-08T18:25:01.044+00:00',
    user_id: 'cccc3333-0000-4000-8000-000000000003',
    user_email: 'admin@gcfi.cf',
    changes: { total: { before: 87500, after: 104125 } },
    ...extra,
  }
}

test('pull : une entrée de journal distante est écrite en local', () => {
  const candidates = historyPullCandidates([], [ligneDistante()])

  assert.equal(candidates.length, 1)
  const [entree] = candidates
  // snake_case → camelCase
  assert.equal(entree.remoteId, 'dddd4444-0000-4000-8000-000000000004')
  assert.equal(entree.invoiceId, 'aaaa1111-0000-4000-8000-000000000001')
  assert.equal(entree.userId, 'cccc3333-0000-4000-8000-000000000003')
  assert.equal(entree.userEmail, 'admin@gcfi.cf')
  assert.equal(entree.action, 'updated')
  // Horodatage normalisé : le tri du journal reste lexicographique.
  assert.equal(entree.timestamp, '2026-12-08T18:25:01.044Z')
  assert.deepEqual(entree.changes, { total: { before: 87500, after: 104125 } })
  assert.equal(entree.syncStatus, 'synced')
})

test('pull : une entrée locale pending garde la main sur sa jumelle distante', () => {
  const locale = entreeJournal({ changes: undefined })
  const candidates = historyPullCandidates([locale], [ligneDistante()])

  assert.deepEqual(candidates, [])
  assert.equal(locale.syncStatus, 'pending')
})

test('pull : un journal poussé avant entry_id n’est pas dupliqué', () => {
  // Entrée locale sans identité distante connue, même événement que le serveur.
  const locale = entreeJournal({
    remoteId: 'eeee5555-0000-4000-8000-000000000005',
    syncStatus: 'synced',
  })
  const candidates = historyPullCandidates([locale], [ligneDistante()])

  assert.deepEqual(candidates, [])
})

test('pull : deux lignes distantes de même événement n’entrent qu’une fois', () => {
  const candidates = historyPullCandidates(
    [],
    [
      ligneDistante(),
      // Même facture, même action, même horodatage : doublon laissé par
      // l'ancien push (clé primaire entière), avec un autre entry_id.
      ligneDistante({
        entry_id: 'ffff6666-0000-4000-8000-000000000006',
        timestamp: '2026-12-08 18:25:01.044+00',
      }),
    ],
  )

  assert.equal(candidates.length, 1)
  assert.equal(candidates[0].remoteId, 'dddd4444-0000-4000-8000-000000000004')
})

test('pull : la conversion de ligne conserve les journaux sans changements', () => {
  const entree = invoiceHistoryFromRow(
    ligneDistante({ action: 'created', changes: null, user_email: null }),
  )

  assert.equal(entree.action, 'created')
  assert.equal(entree.changes, undefined)
  assert.equal(entree.userEmail, undefined)
  assert.equal(entree.syncStatus, 'synced')
})

test('pull : une facture déjà supprimée en local n’est pas écrasée (local prioritaire)', () => {
  const deletedAtLocal = '2026-12-05T08:00:00.000Z'
  const locale = facture({ deletedAt: deletedAtLocal })

  assert.equal(remoteDeletionPatch(locale, deletedAtDistant), null)
  // La ligne reste telle quelle : sa propre suppression partira au prochain push.
  assert.equal(locale.deletedAt, deletedAtLocal)
  assert.equal(locale.syncStatus, 'pending')
})
