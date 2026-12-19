import { reminderSettings } from '../lib/reminders.ts'
import Dexie from 'dexie'
import { migrateBusinessIds } from './businessIds.ts'
import type { Table } from 'dexie'

export type SyncStatus = 'pending' | 'synced' | 'failed'

export interface Payment {
  id?: string
  invoiceId: string
  amount: number
  date: string
  paymentMethod: string
  reference?: string
  userId?: string
  notes?: string
  createdAt: string
  updatedAt: string
  syncStatus: SyncStatus
  deletedAt?: string
}

export interface Client {
  id?: string
  name: string
  phone?: string
  whatsappPhone?: string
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

/** Type de document GCFI : facture définitive ou proforma. */
export type DocumentType = 'proforma' | 'invoice'

/** Client enregistré (carnet) ou client de passage saisi sur le document. */
export type ClientType = 'registered' | 'walkin'

/** Identité d'un client de passage, figée sur le document, sans fiche client. */
export interface WalkinClient {
  name: string
  phone?: string
  address?: string
  nif?: string
}

export interface InvoiceLine {
  productId?: string
  description: string
  quantity: number
  unitPrice: number
  total: number
}

export type InvoiceHistoryAction =
  | 'created'
  | 'auto_approved'
  | 'cancelled'
  | 'updated'
  | 'status_changed'
  | 'converted'
  | 'duplicated'
  | 'deleted'
  /** Fusion de fiches clients (ticket 76) : `mergedFrom` / `mergedTo`. */
  | 'client_merged'
  | 'payment_added'
  | 'payment_deleted'

export interface InvoiceHistory {
  /** Clé auto-incrémentée locale (jamais transmise au serveur). */
  id?: number
  /**
   * Identité globale de l'entrée (uuid généré hors ligne), seule clé
   * partagée entre appareils : c'est elle qui est poussée dans `entry_id` et
   * qui déduplique les entrées au pull.
   */
  remoteId: string
  invoiceId: string
  action: InvoiceHistoryAction
  timestamp: string
  userId?: string
  userEmail?: string
  /** `{ champ: { before, after } }` ou une référence (`toInvoiceId`…). */
  changes?: Record<string, unknown>
  syncStatus: SyncStatus
}

/**
 * Statuts d'une facture. Les trois premiers du circuit de validation
 * (ticket 73) ne sont pas dans l'ordre alphabétique : ils suivent le
 * déroulé brouillon → en attente → approuvée / rejetée → envoyée.
 */
export type InvoiceStatus =
  | 'draft'
  | 'ready'
  | 'pending_approval'
  | 'approved'
  | 'rejected'
  | 'sent'
  | 'paid'
  | 'partial'
  | 'cancelled'
  | 'converted'

export interface ReminderRead {
  id: string
  invoiceId: string
  offset: number
  readAt: string
  userId: string
  syncStatus: SyncStatus
}

export interface Invoice {
  /** Étapes locales à confirmer dans l’ordre lors de la synchronisation. */
  paymentSourceStatus?: InvoiceStatus
  paymentBaseStatus?: 'sent' | 'approved'
  pendingStatusWrites?: Omit<Invoice, 'pendingStatusWrites'>[]
  transitionFrom?: InvoiceStatus
  transitionUserId?: string
  syncConflict?: { remoteStatus: InvoiceStatus; remoteUpdatedAt: string }
  id?: string
  /** Numéro GCFI : `N°<compteur>/<JJMM>/<AA>-GCFI`. */
  number: string
  documentType: DocumentType
  clientType: ClientType
  /** Absent pour un client de passage (`clientType: 'walkin'`). */
  clientId?: string
  /** Identité figée du client au moment de l'émission. */
  clientSnapshot: Client
  walkinClient?: WalkinClient
  /** Champ « Objet » en haut des documents GCFI. */
  objectLabel?: string
  /** Champ « Réf. » (référence externe, bon de commande…). */
  reference?: string
  date: string
  dueDate?: string
  remindersEnabled: boolean
  reminderOffsets?: number[]
  remindersSent?: { offset: number; sentAt: string; channel: 'in-app' | 'push' }[]
  lines: InvoiceLine[]
  subtotal: number
  discount: number
  /** Pourcentage (19 = 19 %). Absent = 0 %, saisissable au besoin. */
  vatRate?: number
  vatAmount: number
  total: number
  /** `converted` : proforma transformée en facture définitive. */
  status: InvoiceStatus
  /**
   * Circuit de validation (ticket 73). Tous facultatifs : `undefined` signifie
   * que l'étape n'a jamais été franchie, ce qui distingue une facture créée
   * avant le circuit d'une facture dont la décision aurait été effacée.
   * Les valeurs `*By` sont des identifiants de profil (uuid) ; le nom reste
   * dans le journal des actions.
   */
  approvalRequestedAt?: string
  approvalRequestedBy?: string
  approvedAt?: string
  approvedBy?: string
  cancelledAt?: string
  cancelledBy?: string
  cancellationReason?: string
  /** Motif affiché au demandeur quand la facture est rejetée. */
  rejectionReason?: string
  /** Émission vers le client, après approbation. */
  sentAt?: string
  sentBy?: string
  /** Moyen d'envoi (`email`, `whatsapp`, `print`…), volontairement libre. */
  sentChannel?: string
  /** Bloc « NB : » facultatif. */
  notes?: string
  /** Ex. « Par orange money », « Par virement bancaire BGFI ». */
  paymentMethod?: string
  /** Ex. numéro Mobile Money ou numéro de compte utilisé. */
  paymentDetails?: string
  createdAt: string
  updatedAt: string
  deletedAt?: string
  syncStatus: SyncStatus
}

/**
 * Nom de la base IndexedDB tel qu'il est stocké sur les appareils. Il garde
 * volontairement l'ancien identifiant `factura-rca` (ticket 71) : renommer une
 * base Dexie en crée une nouvelle, vide, et ferait disparaître factures,
 * clients et produits déjà saisis hors ligne. Le nom affiché de l'application
 * n'a aucun lien avec cet identifiant technique.
 */
export const DB_NAME = 'factura-rca'

export class FacturaDB extends Dexie {
  declare local_settings: Table<{ key: string; userId: string }, string>
  declare reminder_reads: Table<ReminderRead, string>
  declare payments: Table<Payment, string>
  declare clients: Table<Client, string>
  declare products: Table<Product, string>
  declare invoices: Table<Invoice, string>
  declare invoice_history: Table<InvoiceHistory, number>

  constructor() {
    super(DB_NAME)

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

    // v3 : modèle GCFI. Les factures existantes reçoivent les valeurs par
    // défaut. Leur `vatRate` est conservée si elle existe : la remettre à 0
    // afficherait « TVA (0 %) » à côté d'un montant de TVA non nul, et une
    // réédition recalculerait un total faux.
    this.version(3)
      .stores({
        clients: 'id, name, phone, createdAt, syncStatus, deletedAt',
        products: 'id, name, createdAt, syncStatus, deletedAt',
        invoices:
          'id, number, clientId, documentType, date, status, createdAt, syncStatus, deletedAt',
      })
      .upgrade((tx) =>
        tx
          .table<Invoice>('invoices')
          .toCollection()
          .modify((invoice) => {
            invoice.documentType ??= 'invoice'
            invoice.clientType ??= 'registered'
            invoice.vatRate ??= 0
            invoice.clientId ??= invoice.clientSnapshot?.id
          }),
      )

    // v4 : journal des actions sur les factures. `++id` est auto-incrémenté
    // localement ; les entrées en attente sont poussées vers Supabase.
    this.version(4).stores({
      clients: 'id, name, phone, createdAt, syncStatus, deletedAt',
      products: 'id, name, createdAt, syncStatus, deletedAt',
      invoices:
        'id, number, clientId, documentType, date, status, createdAt, syncStatus, deletedAt',
      invoice_history: '++id, invoiceId, timestamp, syncStatus',
    })

    // v5 : journal partagé entre appareils. `remoteId` (uuid) identifie
    // l'entrée sur le serveur : sans lui, deux appareils écraseraient les
    // journaux l'un de l'autre. Les entrées existantes reçoivent un uuid ;
    // celles déjà poussées sont reconnues au pull par leur clé naturelle
    // (facture + action + horodatage) et ne sont donc pas dupliquées.
    this.version(5)
      .stores({
        clients: 'id, name, phone, createdAt, syncStatus, deletedAt',
        products: 'id, name, createdAt, syncStatus, deletedAt',
        invoices:
          'id, number, clientId, documentType, date, status, createdAt, syncStatus, deletedAt',
        invoice_history: '++id, &remoteId, invoiceId, timestamp, syncStatus',
      })
      .upgrade((tx) =>
        tx
          .table<InvoiceHistory>('invoice_history')
          .toCollection()
          .modify((entry) => {
            if (!entry.remoteId) entry.remoteId = uuid()
          }),
      )

    // v6 : circuit de validation (ticket 73). Aucune donnée n'est réécrite :
    // les colonnes `approval*` et `sent*` sont facultatives, donc une facture
    // existante se retrouve simplement hors circuit (toutes à `undefined`) et
    // garde son statut actuel. Le schéma est redéclaré à l'identique pour que
    // Dexie enregistre la nouvelle version sans toucher aux index.
    this.version(6).stores({
      clients: 'id, name, phone, createdAt, syncStatus, deletedAt',
      products: 'id, name, createdAt, syncStatus, deletedAt',
      invoices:
        'id, number, clientId, documentType, date, status, createdAt, syncStatus, deletedAt',
      invoice_history: '++id, &remoteId, invoiceId, timestamp, syncStatus',
    })
    this.version(7).stores({}).upgrade(tx =>
      tx.table<Invoice>('invoices').toCollection().modify(invoice => {
        Object.assign(invoice, reminderSettings(invoice.dueDate, invoice.remindersEnabled, invoice.reminderOffsets))
      }),
    )
    this.version(8).stores({ reminder_reads: 'id, userId, syncStatus' })
    this.version(9).stores({ local_settings: 'key' })
    this.version(10).stores({ payments: 'id, invoiceId, date, createdAt, syncStatus' }).upgrade(migrateBusinessIds)
  }
}

export const db = new FacturaDB()

/** Attribue la base existante au premier compte qui l'ouvre après la mise à jour. */
export function claimLocalWorkspace(userId: string): Promise<boolean> {
  return db.transaction('rw', db.local_settings, async () => {
    const owner = await db.local_settings.get('owner')
    if (owner) return owner.userId === userId
    await db.local_settings.add({ key: 'owner', userId })
    return true
  })
}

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
