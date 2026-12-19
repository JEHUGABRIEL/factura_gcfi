import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Invoice } from '../db/db.ts'
import {
  buildClientIdentity,
  buildConvertedInvoice,
  buildDuplicateInvoice,
  clientName,
  diffInvoice,
  documentLabel,
  formatShortDate,
  pdfFileName,
  showsDraftWatermark,
  taxSummary,
} from './document.ts'

function facture(extra: Partial<Invoice> = {}): Invoice {
  return {
    id: 'cccc3333-0000-4000-8000-000000000001',
    number: 'N°74/1808/26-GCFI',
    remindersEnabled: false,
    documentType: 'invoice',
    clientType: 'registered',
    clientId: 'dddd4444-0000-4000-8000-000000000002',
    clientSnapshot: {
      id: 'dddd4444-0000-4000-8000-000000000002',
      name: 'SOCIÉTÉ KLÉBER',
      createdAt: '2026-01-10T08:00:00.000Z',
      syncStatus: 'synced',
    },
    date: '2026-08-18',
    lines: [{ description: 'Kit starlink', quantity: 1, unitPrice: 200000, total: 200000 }],
    subtotal: 200000,
    discount: 0,
    vatRate: 0,
    vatAmount: 0,
    total: 200000,
    status: 'sent',
    createdAt: '2026-08-18T09:00:00.000Z',
    updatedAt: '2026-08-18T09:00:00.000Z',
    syncStatus: 'pending',
    ...extra,
  }
}

test('client: une fiche enregistrée imprime le snapshot', () => {
  assert.equal(clientName(facture()), 'SOCIÉTÉ KLÉBER')
})

test('client de circonstance : le nom saisi remplace le snapshot', () => {
  const walkin = facture({
    clientType: 'walkin',
    clientId: undefined,
    walkinClient: { name: 'KONAMNA Michel', phone: '72727208' },
  })

  assert.equal(clientName(walkin), 'KONAMNA Michel')
})

test('client de circonstance sans nom saisi : repli sur le snapshot', () => {
  assert.equal(clientName(facture({ clientType: 'walkin' })), 'SOCIÉTÉ KLÉBER')
})

test('identité client enregistré : snapshot recopié et clientId conservé', () => {
  const identite = buildClientIdentity({
    clientType: 'registered',
    walkin: { name: '', phone: '', nif: '' },
    registered: facture().clientSnapshot,
    createdAt: '2026-08-18T10:00:00.000Z',
  })

  assert.equal(identite.clientId, 'dddd4444-0000-4000-8000-000000000002')
  assert.equal(identite.clientSnapshot.name, 'SOCIÉTÉ KLÉBER')
  assert.equal(identite.walkinClient, undefined)
})

test('identité client de circonstance : snapshot construit, sans clientId', () => {
  const identite = buildClientIdentity({
    clientType: 'walkin',
    walkin: { name: '  KONAMNA Michel ', phone: ' 72727208 ', nif: '' },
    createdAt: '2026-08-18T10:00:00.000Z',
  })

  assert.equal(identite.clientId, undefined)
  assert.equal(identite.clientSnapshot.name, 'KONAMNA Michel')
  assert.equal(identite.clientSnapshot.phone, '72727208')
  assert.equal(identite.clientSnapshot.syncStatus, 'pending')
  assert.deepEqual(identite.walkinClient, {
    name: 'KONAMNA Michel',
    phone: '72727208',
    nif: undefined,
  })
  // Le nom saisi est celui qu'imprime le document.
  assert.equal(clientName(facture({ clientType: 'walkin', ...identite })), 'KONAMNA Michel')
})

test('conversion : nouvelle facture, nouveau numéro, données conservées', () => {
  const proforma = facture({
    documentType: 'proforma',
    approvedBy: 'approbateur',
    sentBy: 'expediteur',
    number: 'N°7/1808/26-GCFI',
    objectLabel: 'Achat kit Starlink et abonnement internet',
  })

  const convertie = buildConvertedInvoice({
    proforma,
    number: 'N°8/1808/26-GCFI',
    id: 'eeee5555-0000-4000-8000-000000000009',
    now: '2026-08-20T09:00:00.000Z',
  })

  assert.equal(convertie.documentType, 'invoice')
  assert.equal(convertie.number, 'N°8/1808/26-GCFI')
  assert.notEqual(convertie.number, proforma.number)
  assert.equal(convertie.id, 'eeee5555-0000-4000-8000-000000000009')
  assert.equal(convertie.status, 'ready')
  assert.equal(convertie.approvedBy, undefined)
  assert.equal(convertie.sentBy, undefined)
  assert.equal(convertie.syncStatus, 'pending')

  // Les données de la proforma sont reprises telles quelles.
  assert.equal(convertie.objectLabel, proforma.objectLabel)
  assert.deepEqual(convertie.clientSnapshot, proforma.clientSnapshot)
  assert.deepEqual(convertie.lines, proforma.lines)
  assert.equal(convertie.total, proforma.total)
  assert.equal(convertie.date, proforma.date)

  // La proforma d'origine n'est pas mutée par la construction.
  assert.equal(proforma.documentType, 'proforma')
  assert.equal(proforma.status, 'sent')
  assert.equal(proforma.number, 'N°7/1808/26-GCFI')
})

test('duplication : nouveau brouillon, données commerciales conservées, statut et champs techniques réinitialisés', () => {
  const original = facture({
    documentType: 'proforma',
    status: 'paid',
    objectLabel: 'Achat kit Starlink et abonnement internet',
    reference: 'N°0073/D-GCFI/26',
    dueDate: '2026-12-31',
    lines: [
      { description: 'Kit starlink', quantity: 1, unitPrice: 100000, total: 100000 },
      { description: 'Abonnement', quantity: 1, unitPrice: 85000, total: 85000 },
      { description: 'Installation', quantity: 1, unitPrice: 100000, total: 100000 },
    ],
    subtotal: 285000,
    discount: 5000,
    vatRate: 19,
    vatAmount: 53200,
    total: 333200,
    notes: 'Paiement attendu avant échéance.',
    paymentMethod: 'Par virement bancaire',
    paymentDetails: '37151239101-82',
  }) as Invoice & { convertedFrom?: string; convertedTo?: string }
  original.convertedFrom = 'proforma-source'
  original.convertedTo = 'facture-cible'

  const copy = buildDuplicateInvoice({
    invoice: original,
    id: 'nouveau-brouillon',
    number: 'N°75/0812/26-GCFI',
    now: '2026-12-08T10:00:00.000Z',
    options: {
      documentType: 'invoice',
      date: '2026-12-08',
      keepNotes: true,
    },
  })

  assert.equal(copy.id, 'nouveau-brouillon')
  assert.equal(copy.number, 'N°75/0812/26-GCFI')
  assert.equal(copy.documentType, 'invoice')
  assert.equal(copy.date, '2026-12-08')
  assert.equal(copy.status, 'draft')
  assert.equal(copy.createdAt, '2026-12-08T10:00:00.000Z')
  assert.equal(copy.updatedAt, '2026-12-08T10:00:00.000Z')
  assert.equal(copy.syncStatus, 'pending')

  assert.deepEqual(copy.lines, original.lines)
  assert.notEqual(copy.lines, original.lines)
  assert.notEqual(copy.lines[0], original.lines[0])
  assert.deepEqual(copy.clientSnapshot, original.clientSnapshot)
  assert.notEqual(copy.clientSnapshot, original.clientSnapshot)
  assert.equal(copy.clientId, original.clientId)
  assert.equal(copy.subtotal, original.subtotal)
  assert.equal(copy.discount, original.discount)
  assert.equal(copy.vatRate, original.vatRate)
  assert.equal(copy.vatAmount, original.vatAmount)
  assert.equal(copy.total, original.total)
  assert.equal(copy.objectLabel, original.objectLabel)
  assert.equal(copy.reference, original.reference)
  assert.equal(copy.dueDate, original.dueDate)
  assert.equal(copy.notes, original.notes)
  assert.equal(copy.paymentMethod, original.paymentMethod)
  assert.equal(copy.paymentDetails, original.paymentDetails)

  // Les champs techniques de l'original ne suivent pas le nouveau document.
  assert.equal('convertedFrom' in copy, false)
  assert.equal('convertedTo' in copy, false)
  assert.equal(original.status, 'paid')
  assert.equal(original.number, 'N°74/1808/26-GCFI')
})

test('édition : seuls les champs réellement modifiés sont journalisés', () => {
  const before = facture({
    objectLabel: 'Achat kit',
    notes: 'Note initiale.',
    lines: [{ description: 'Kit starlink', quantity: 1, unitPrice: 200000, total: 200000 }],
    subtotal: 200000,
    total: 200000,
  })
  const after = {
    ...before,
    objectLabel: 'Achat kit Starlink',
    subtotal: 250000,
    total: 250000,
    updatedAt: '2026-12-08T11:00:00.000Z',
  }

  const changes = diffInvoice(before, after)

  assert.deepEqual(Object.keys(changes).sort(), ['objectLabel', 'subtotal', 'total'])
  assert.deepEqual(changes.objectLabel, {
    before: 'Achat kit',
    after: 'Achat kit Starlink',
  })
  assert.deepEqual(changes.subtotal, { before: 200000, after: 250000 })
  assert.deepEqual(changes.total, { before: 200000, after: 250000 })
  // Un simple changement d'horodatage ne crée pas d'entrée.
  assert.deepEqual(diffInvoice(before, { ...before, updatedAt: after.updatedAt }), {})
})

test('duplication : notes retirées et client de passage conservé', () => {
  const original = facture({
    clientType: 'walkin',
    clientId: undefined,
    walkinClient: { name: 'KONAMNA Michel', phone: '72727208' },
    notes: 'Note à ne pas recopier.',
  })

  const copy = buildDuplicateInvoice({
    invoice: original,
    id: 'nouveau-brouillon',
    number: 'N°75/0812/26-GCFI',
    now: '2026-12-08T10:00:00.000Z',
    options: {
      documentType: 'proforma',
      date: '2026-12-08',
      keepNotes: false,
    },
  })

  assert.equal(copy.notes, undefined)
  assert.equal(copy.clientType, 'walkin')
  assert.equal(copy.clientId, undefined)
  assert.deepEqual(copy.walkinClient, original.walkinClient)
  assert.notEqual(copy.walkinClient, original.walkinClient)
})

test('conversion refusée pour une facture ou une proforma déjà convertie', () => {
  const commun = {
    number: 'N°9/1808/26-GCFI',
    id: 'ffff6666-0000-4000-8000-000000000010',
    now: '2026-08-20T09:00:00.000Z',
  }

  assert.throws(
    () => buildConvertedInvoice({ proforma: facture(), ...commun }),
    /Seule une proforma/,
  )
  assert.throws(
    () =>
      buildConvertedInvoice({
        proforma: facture({ documentType: 'proforma', status: 'converted' }),
        ...commun,
      }),
    /déjà été convertie/,
  )
})

test('nom du fichier PDF : les barres obliques deviennent des tirets', () => {
  assert.equal(pdfFileName('N°74/1808/26-GCFI'), 'N°74-1808-26-GCFI.pdf')
})

test('date JJ/MM/AA', () => {
  assert.equal(formatShortDate('2026-08-18'), '18/08/26')
  assert.equal(formatShortDate('2026-01-05'), '05/01/26')
  assert.equal(formatShortDate(undefined), '—')
})

test('titre du document selon le type', () => {
  assert.equal(documentLabel(facture()), 'FACTURE')
  assert.equal(documentLabel(facture({ documentType: 'proforma' })), 'PROFORMA')
})

test('filigrane BROUILLON : réservé au document inachevé', () => {
  assert.equal(showsDraftWatermark(facture({ status: 'draft' })), true)
  for (const status of ['ready', 'pending_approval', 'rejected', 'approved', 'sent', 'paid'] as const) {
    assert.equal(showsDraftWatermark(facture({ status })), false, status)
  }
  // Documents hors circuit de validation : jamais de filigrane.
  assert.equal(showsDraftWatermark(facture({ status: 'converted' })), false)
})

test('document 100 % HT : aucune ligne de TVA', () => {
  const resume = taxSummary(facture())

  assert.equal(resume.showsVat, false)
  assert.equal(resume.taxable, 200000)
  assert.equal(resume.total, 200000)
})

test('TVA 19 % : le document affiche la TVA et le total TTC', () => {
  const resume = taxSummary(
    facture({ vatRate: 19, vatAmount: 38000, total: 238000 }),
  )

  assert.equal(resume.showsVat, true)
  assert.equal(resume.taxable, 200000)
  assert.equal(resume.vatAmount, 38000)
  assert.equal(resume.total, 238000)
})

test('remise déduite du HT, TVA calculée après remise', () => {
  const resume = taxSummary(
    facture({
      discount: 20000,
      vatRate: 19,
      vatAmount: 34200,
      total: 214200,
    }),
  )

  assert.equal(resume.taxable, 180000)
  assert.equal(resume.total, 214200)
})

test('montant de TVA sans taux (donnée ancienne) : TVA affichée quand même', () => {
  assert.equal(taxSummary(facture({ vatAmount: 5000 })).showsVat, true)
})
