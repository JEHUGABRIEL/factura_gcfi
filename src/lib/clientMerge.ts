import type { Client } from '../db/db'

/**
 * Fusion de fiches clients (ticket 76).
 *
 * Le client « maître » est conservé ; les autres voient leurs factures
 * réaffectées (`clientId`), puis sont marqués supprimés. Le `clientSnapshot`
 * des factures n'est **jamais** touché : le document émis garde l'identité
 * figée au moment de l'émission.
 */
export type MergeStore = {
  invoicesForClient(clientId: string): Promise<{ id?: string }[]>
  updateInvoiceClient(invoiceId: string, clientId: string): Promise<unknown>
  updateClient(clientId: string, changes: Partial<Client>): Promise<unknown>
  /** Journalise la fusion sur la facture concernée (`client_merged`). */
  logMerge(invoiceId: string, changes: Record<string, unknown>): Promise<void>
}

export type MergeResult = {
  masterId: string
  mergedClients: number
  movedInvoices: number
}

export async function mergeClients(
  master: Client,
  duplicates: readonly Client[],
  store: MergeStore,
): Promise<MergeResult> {
  if (!master.id) throw new Error('Client maître sans identifiant.')

  const now = new Date().toISOString()
  let mergedClients = 0
  let movedInvoices = 0

  for (const duplicate of duplicates) {
    if (!duplicate.id || duplicate.id === master.id || duplicate.deletedAt) {
      continue
    }

    const invoices = await store.invoicesForClient(duplicate.id)
    for (const invoice of invoices) {
      if (!invoice.id) continue
      await store.updateInvoiceClient(invoice.id, master.id)
      await store.logMerge(invoice.id, {
        mergedFrom: duplicate.id,
        mergedTo: master.id,
      })
      movedInvoices += 1
    }

    await store.updateClient(duplicate.id, {
      deletedAt: now,
      syncStatus: 'pending',
    })
    mergedClients += 1
  }

  return { masterId: master.id, mergedClients, movedInvoices }
}
