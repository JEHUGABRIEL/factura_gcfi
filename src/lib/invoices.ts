import { db, uuid } from '../db/db'
import type { Invoice } from '../db/db'
import {
  buildConvertedInvoice,
  buildDuplicateInvoice,
} from './document'
import type { DuplicateInvoiceOptions } from './document'
import { stageInvoiceTransition } from './invoiceWorkflow'
import { logInvoiceAction } from './history'
import { buildInvoiceNumber, nextSequenceFrom, referenceFromInvoiceNumber } from './invoiceNumber'

/**
 * Numéro GCFI suivant pour la date d'émission du document.
 *
 * Le compteur est global : proformas et factures définitives partagent la même
 * série, et il n'est pas remis à zéro au changement d'année. La date du numéro
 * est celle du document (et non celle du jour), pour qu'un document antidaté
 * reste cohérent.
 */
export async function nextInvoiceNumber(date: string): Promise<string> {
  const taken = new Set<string>()
  const numbers: string[] = []

  await db.invoices.each((invoice) => {
    taken.add(invoice.number)
    numbers.push(invoice.number)
  })

  let sequence = nextSequenceFrom(numbers)
  let number = buildInvoiceNumber(sequence, date)

  // Un numéro déjà présent (restauration de sauvegarde, deux appareils…) est
  // sauté : le compteur doit rester unique.
  while (taken.has(number)) {
    sequence += 1
    number = buildInvoiceNumber(sequence, date)
  }

  return number
}

/**
 * Crée un brouillon à partir d'un document existant. Le compteur GCFI avance
 * et la date du numéro est celle choisie dans la modale de duplication.
 */
export async function duplicateInvoice(
  invoice: Invoice,
  options: DuplicateInvoiceOptions,
): Promise<string> {
  const now = new Date().toISOString()
  const id = uuid()
  await db.transaction('rw', db.invoices, async () => {
    const number = await nextInvoiceNumber(options.date)
    const draft = buildDuplicateInvoice({ invoice, id, number, now, options })
    await db.invoices.add({ ...draft, reference: referenceFromInvoiceNumber(number) })
  })
  await logInvoiceAction(
    id,
    'duplicated',
    invoice.id ? { fromInvoiceId: invoice.id } : undefined,
  )
  return id
}

/**
 * Convertit une proforma en facture définitive : nouveau document numéroté
 * (le compteur global avance), proforma d'origine marquée « Convertie ».
 * Les deux écritures sont faites dans une seule transaction : jamais de
 * facture sans proforma convertie, ni l'inverse.
 *
 * Le numéro reprend la date d'émission de la proforma — le document conserve
 * ses données, seul son compteur change. La date reste modifiable ensuite.
 */
export async function convertProforma(proforma: Invoice): Promise<string> {
  if (!proforma.id) throw new Error('Proforma sans identifiant.')
  const proformaId = proforma.id

  const now = new Date().toISOString()
  const factureId = uuid()

  await db.transaction('rw', db.invoices, async () => {
    const number = await nextInvoiceNumber(proforma.date)
    const facture = buildConvertedInvoice({ proforma, number, id: factureId, now })
    await db.invoices.add({ ...facture, reference: referenceFromInvoiceNumber(number) })
    await stageInvoiceTransition(proforma, { status: 'converted' })
  })

  await logInvoiceAction(proformaId, 'converted', {
    toInvoiceId: factureId,
  })

  return factureId
}
