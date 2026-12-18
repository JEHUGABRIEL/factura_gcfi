import Dexie from 'dexie'
import type { Transaction } from 'dexie'
import type { Invoice } from './db.ts'
import { readId } from '../lib/reminders.ts'

export async function businessId(id: string): Promise<string> {
  if (/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id)) return id.toLowerCase()
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('factura:' + id)))
  const hex = Array.from(bytes.slice(0, 16), n => n.toString(16).padStart(2, '0')).join('')
  return [hex.slice(0,8), hex.slice(8,12), '8' + hex.slice(13,16), 'a' + hex.slice(17,20), hex.slice(20)].join('-')
}

export async function invoiceIds(invoice: Omit<Invoice, 'pendingStatusWrites'>) {
  if (invoice.id) invoice.id = await businessId(invoice.id)
  if (invoice.clientId) invoice.clientId = await businessId(invoice.clientId)
  if (invoice.clientSnapshot.id) invoice.clientSnapshot.id = await businessId(invoice.clientSnapshot.id)
  for (const line of invoice.lines) if (line.productId) line.productId = await businessId(line.productId)
}

export async function migrateBusinessIds(tx: Transaction) {
  for (const name of ['clients', 'products', 'invoices', 'invoice_history', 'reminder_reads']) {
    const table = tx.table(name)
    for (const row of await table.toArray()) {
      const old = row.id
      await Dexie.waitFor((async () => {
        if (name === 'invoices') {
          await invoiceIds(row)
          for (const step of row.pendingStatusWrites ?? []) await invoiceIds(step)
        } else if (name === 'clients' || name === 'products') row.id = await businessId(old)
        else {
          row.invoiceId = await businessId(row.invoiceId)
          if (name === 'reminder_reads') row.id = readId(row.userId, row.invoiceId, row.offset)
          for (const key of ['fromInvoiceId','toInvoiceId','mergedFrom','mergedTo']) {
            if (typeof row.changes?.[key] === 'string') row.changes[key] = await businessId(row.changes[key])
          }
        }
      })())
      if (old !== row.id) {
        await table.add(row)
        await table.delete(old)
      } else await table.put(row)
    }
  }
}
