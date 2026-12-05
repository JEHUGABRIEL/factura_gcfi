import { db } from '../db/db'
import type { Client, Invoice, Product } from '../db/db'

export type BackupFile = {
  app: 'factura-rca'
  version: 1
  exportedAt: string
  clients: Client[]
  products: Product[]
  invoices: Invoice[]
}

export type RestoreCounts = {
  clients: number
  products: number
  invoices: number
}

export async function createBackup(): Promise<BackupFile> {
  const [clients, products, invoices] = await Promise.all([
    db.clients.toArray(),
    db.products.toArray(),
    db.invoices.toArray(),
  ])

  return {
    app: 'factura-rca',
    version: 1,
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
  link.download = `factura-rca-${new Date().toISOString().slice(0, 10)}.json`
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

  if (parsed.app !== 'factura-rca') {
    throw new Error('Fichier de sauvegarde non reconnu.')
  }

  const clients = Array.isArray(parsed.clients) ? parsed.clients : []
  const products = Array.isArray(parsed.products) ? parsed.products : []
  const invoices = Array.isArray(parsed.invoices) ? parsed.invoices : []

  await db.transaction(
    'rw',
    db.clients,
    db.products,
    db.invoices,
    async () => {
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
