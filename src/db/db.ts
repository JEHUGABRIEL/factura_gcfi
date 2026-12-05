import Dexie from 'dexie'
import type { Table } from 'dexie'

export type SyncStatus = 'pending' | 'synced' | 'failed'

export interface Client {
  id?: string
  name: string
  phone?: string
  email?: string
  address?: string
  nif?: string
  createdAt: string
  deletedAt?: string
  syncStatus: SyncStatus
}

export interface Product {
  id?: string
  name: string
  description?: string
  unitPrice: number
  unit?: string
  createdAt: string
  deletedAt?: string
  syncStatus: SyncStatus
}

export interface InvoiceLine {
  productId?: string
  description: string
  quantity: number
  unitPrice: number
  total: number
}

export interface Invoice {
  id?: string
  number: string
  clientId: string
  clientSnapshot: Client
  date: string
  dueDate?: string
  lines: InvoiceLine[]
  subtotal: number
  discount: number
  vatRate: number
  vatAmount: number
  total: number
  status: 'draft' | 'sent' | 'paid' | 'partial' | 'cancelled'
  notes?: string
  createdAt: string
  updatedAt: string
  deletedAt?: string
  syncStatus: SyncStatus
}

export class FacturaDB extends Dexie {
  declare clients: Table<Client, string>
  declare products: Table<Product, string>
  declare invoices: Table<Invoice, string>

  constructor() {
    super('factura-rca')

    this.version(1).stores({
      clients: 'id, name, phone, createdAt, syncStatus',
      products: 'id, name, createdAt, syncStatus',
      invoices: 'id, number, clientId, date, status, createdAt, syncStatus',
    })

    // v2 : suppression douce. L'index sur deletedAt permet de retrouver
    // les éléments supprimés (purge) sans parcourir toute la table.
    this.version(2).stores({
      clients: 'id, name, phone, createdAt, syncStatus, deletedAt',
      products: 'id, name, createdAt, syncStatus, deletedAt',
      invoices:
        'id, number, clientId, date, status, createdAt, syncStatus, deletedAt',
    })
  }
}

export const db = new FacturaDB()

/**
 * Identifiant unique pour les enregistrements hors ligne.
 * `crypto.randomUUID` n'existe qu'en contexte sécurisé (https/localhost),
 * d'où le repli manuel sur un UUID v4.
 */
export function uuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }

  const bytes = new Uint8Array(16)
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes)
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256)
    }
  }

  // Version 4 + variante RFC 4122.
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80

  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}
