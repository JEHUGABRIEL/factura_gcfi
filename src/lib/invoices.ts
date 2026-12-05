import { db } from '../db/db'

/** FAC-AAAA-XXXX, incrémenté sur les factures de l'année en cours. */
export async function nextInvoiceNumber(): Promise<string> {
  const year = new Date().getFullYear()
  const count = await db.invoices.where('date').startsWith(`${year}-`).count()

  let sequence = count + 1
  let number = `FAC-${year}-${String(sequence).padStart(4, '0')}`

  while ((await db.invoices.where('number').equals(number).count()) > 0) {
    sequence += 1
    number = `FAC-${year}-${String(sequence).padStart(4, '0')}`
  }

  return number
}
