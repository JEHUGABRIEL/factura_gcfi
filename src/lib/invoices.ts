import { db } from '../db/db'
import { buildInvoiceNumber, nextSequenceFrom } from './invoiceNumber'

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
