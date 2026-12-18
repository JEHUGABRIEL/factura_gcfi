import { businessId, invoiceIds } from '../db/businessIds'
import { reminderSettings } from './reminders'
import { db } from '../db/db'
import type { Client, Invoice, Product, Payment } from '../db/db'

/**
 * Identifiant du format de sauvegarde (ticket 71). Les fichiers exportés avant
 * le renommage portent `factura-rca` : la restauration accepte les deux
 * valeurs pour ne pas rejeter les sauvegardes existantes.
 */
const BACKUP_APP_ID = 'factura-gcfi-telecom'
const LEGACY_BACKUP_APP_ID = 'factura-rca'

export type BackupFile = {
  app: typeof BACKUP_APP_ID
  version: 1
  exportedAt: string
  clients: Client[]
  products: Product[]
  payments?: Payment[]
  invoices: Invoice[]
}

export type RestoreCounts = {
  clients: number
  products: number
  invoices: number
}

export async function createBackup(): Promise<BackupFile> {
  const [clients, products, invoices, payments] = await Promise.all([
    db.clients.toArray(),
    db.products.toArray(),
    db.invoices.toArray(),
    db.payments.toArray(),
  ])

  return {
    app: BACKUP_APP_ID,
    version: 1,
    payments,
    exportedAt: new Date().toISOString(),
    clients,
    products,
    invoices,
  }
}

export function downloadBackup(backup: BackupFile): void {
  const blob = new Blob([JSON.stringify(backup, null, 2)], {
    type: 'application/json',
  })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `factura-gcfi-telecom-${new Date().toISOString().slice(0, 10)}.json`
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

/**
 * Restaure une sauvegarde : les enregistrements sont fusionnés par id
 * (aucune suppression) et repassent en `pending` pour être renvoyés au serveur.
 */
export async function restoreBackup(text: string): Promise<RestoreCounts> {
  let parsed: Partial<BackupFile>

  try {
    parsed = JSON.parse(text) as Partial<BackupFile>
  } catch {
    throw new Error('Fichier JSON invalide.')
  }

  const appId: string | undefined = parsed.app
  if (appId !== BACKUP_APP_ID && appId !== LEGACY_BACKUP_APP_ID) {
    throw new Error('Fichier de sauvegarde non reconnu.')
  }

  const clients = Array.isArray(parsed.clients) ? parsed.clients : []
  const products = Array.isArray(parsed.products) ? parsed.products : []
  const invoices = Array.isArray(parsed.invoices) ? parsed.invoices : []

  const payments = Array.isArray(parsed.payments) ? parsed.payments : []
  for (const row of [...clients, ...products]) if (row.id) row.id = await businessId(row.id)
  for (const invoice of invoices) {
    await invoiceIds(invoice)
    for (const step of invoice.pendingStatusWrites ?? []) await invoiceIds(step)
  }
  await db.transaction(
    'rw',
    [db.payments, db.clients,
    db.products,
    db.invoices],
    async () => {
      await db.payments.bulkPut(payments.map(p => ({ ...p, syncStatus: 'pending' as const })))
      await db.clients.bulkPut(
        clients.map((client) => ({ ...client, syncStatus: 'pending' as const })),
      )
      await db.products.bulkPut(
        products.map((product) => ({
          ...product,
          syncStatus: 'pending' as const,
        })),
      )
      await db.invoices.bulkPut(
        invoices.map((invoice) => ({
          ...invoice,
          ...reminderSettings(invoice.dueDate, invoice.remindersEnabled, invoice.reminderOffsets),
          syncStatus: 'pending' as const,
        })),
      )
    },
  )

  return {
    clients: clients.length,
    products: products.length,
    invoices: invoices.length,
  }
}
