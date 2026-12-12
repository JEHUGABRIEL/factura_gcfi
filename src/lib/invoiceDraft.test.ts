import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  DRAFT_VERSION,
  NEW_INVOICE_DRAFT_KEY,
  clearInvoiceDraft,
  invoiceDraftKey,
  isDraftWorthSaving,
  parseInvoiceDraft,
  readInvoiceDraft,
  writeInvoiceDraft,
} from './invoiceDraft.ts'
import type { DraftStorage, InvoiceDraft } from './invoiceDraft.ts'

function memoryStorage(initial: Record<string, string> = {}): DraftStorage & {
  entries: Map<string, string>
} {
  const entries = new Map(Object.entries(initial))
  return {
    entries,
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => {
      entries.set(key, value)
    },
    removeItem: (key) => {
      entries.delete(key)
    },
  }
}

function draft(overrides: Partial<InvoiceDraft> = {}): InvoiceDraft {
  return {
    version: DRAFT_VERSION,
    savedAt: '2026-12-11T09:00:00.000Z',
    documentType: 'invoice',
    clientType: 'registered',
    clientId: 'client-1',
    walkinName: '',
    walkinPhone: '',
    walkinNif: '',
    date: '2026-12-11',
    dueDate: '',
    objectLabel: 'Pause-café et déjeuner',
    reference: 'N°0028/D-GCFI/26',
    lines: [
      {
        key: 'ligne-1',
        productId: '',
        description: 'Pause-café et déjeuner',
        quantity: '1',
        unitPrice: '1638000',
      },
    ],
    discount: '',
    vatRate: '',
    notes: '',
    paymentMethod: 'Par orange money',
    paymentDetails: '72727208',
    ...overrides,
  }
}

test('la clé distingue création et édition', () => {
  assert.equal(invoiceDraftKey(), NEW_INVOICE_DRAFT_KEY)
  assert.equal(invoiceDraftKey('abc-123'), 'invoice-draft-abc-123')
})

test('aller-retour : le brouillon relu est identique', () => {
  const storage = memoryStorage()
  const key = invoiceDraftKey('abc-123')
  assert.equal(writeInvoiceDraft(storage, key, draft()), true)

  const restored = readInvoiceDraft(storage, key)
  assert.deepEqual(restored, draft())
})

test('un brouillon corrompu est ignoré et supprimé', () => {
  const storage = memoryStorage({ [NEW_INVOICE_DRAFT_KEY]: '{ pas du json' })
  assert.equal(readInvoiceDraft(storage, NEW_INVOICE_DRAFT_KEY), null)
  assert.equal(storage.entries.has(NEW_INVOICE_DRAFT_KEY), false)
})

test('une autre version de brouillon est ignorée', () => {
  const storage = memoryStorage({
    [NEW_INVOICE_DRAFT_KEY]: JSON.stringify({ ...draft(), version: 99 }),
  })
  assert.equal(readInvoiceDraft(storage, NEW_INVOICE_DRAFT_KEY), null)
  assert.equal(storage.entries.has(NEW_INVOICE_DRAFT_KEY), false)
})

test('une ligne sans clé invalide le brouillon', () => {
  const raw = JSON.stringify({
    ...draft(),
    lines: [{ description: 'sans clé', quantity: '1', unitPrice: '10' }],
  })
  assert.equal(parseInvoiceDraft(raw), null)
})

test('les champs absents retombent sur des valeurs sûres', () => {
  const restored = parseInvoiceDraft(
    JSON.stringify({ version: DRAFT_VERSION, lines: [] }),
  )
  assert.ok(restored)
  assert.equal(restored.documentType, 'invoice')
  assert.equal(restored.clientType, 'registered')
  assert.equal(restored.objectLabel, '')
  assert.deepEqual(restored.lines, [])
})

test('un formulaire vierge n’est pas conservé', () => {
  assert.equal(
    isDraftWorthSaving(
      draft({
        clientId: '',
        objectLabel: '',
        reference: '',
        notes: '',
        lines: [
          {
            key: 'ligne-1',
            productId: '',
            description: '',
            quantity: '1',
            unitPrice: '',
          },
        ],
      }),
    ),
    false,
  )
})

test('une saisie métier suffit à conserver le brouillon', () => {
  assert.equal(isDraftWorthSaving(draft()), true)
  assert.equal(
    isDraftWorthSaving(
      draft({
        clientId: '',
        objectLabel: '',
        reference: '',
        lines: [
          {
            key: 'ligne-1',
            productId: '',
            description: '',
            quantity: '1',
            unitPrice: '5000',
          },
        ],
      }),
    ),
    true,
  )
  assert.equal(
    isDraftWorthSaving(
      draft({ clientId: '', objectLabel: '', reference: '', lines: [] }),
    ),
    false,
  )
})

test('aucune donnée sensible n’est sérialisée', () => {
  const storage = memoryStorage()
  writeInvoiceDraft(storage, NEW_INVOICE_DRAFT_KEY, draft())
  const raw = storage.entries.get(NEW_INVOICE_DRAFT_KEY) ?? ''

  for (const forbidden of ['signature', 'cachet', 'stamp', 'token', 'password']) {
    assert.equal(raw.toLowerCase().includes(forbidden), false, forbidden)
  }
})

test('un stockage qui refuse l’écriture ne casse pas le formulaire', () => {
  const storage: DraftStorage = {
    getItem: () => {
      throw new Error('SecurityError')
    },
    setItem: () => {
      throw new Error('QuotaExceededError')
    },
    removeItem: () => {
      throw new Error('SecurityError')
    },
  }

  assert.equal(writeInvoiceDraft(storage, NEW_INVOICE_DRAFT_KEY, draft()), false)
  assert.equal(readInvoiceDraft(storage, NEW_INVOICE_DRAFT_KEY), null)
  assert.doesNotThrow(() => clearInvoiceDraft(storage, NEW_INVOICE_DRAFT_KEY))
})
