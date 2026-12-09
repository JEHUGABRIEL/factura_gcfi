import type { Table } from 'dexie'
import { db } from '../db/db'
import type {
  Client,
  ClientType,
  DocumentType,
  Invoice,
  InvoiceHistory,
  InvoiceLine,
  Product,
  SyncStatus,
  WalkinClient,
} from '../db/db'
import { supabase } from './supabase'
import { historyPullCandidates, remoteDeletionPatch } from './syncMerge'
import type { RemoteHistoryRow } from './syncMerge'

export type SyncOutcome = {
  ok: boolean
  synced: number
  pulled: number
  failed: number
  message?: string
}

type Counts = { synced: number; failed: number }

type ClientRow = {
  id: string
  name: string
  phone: string | null
  email: string | null
  address: string | null
  nif: string | null
  created_at: string
  deleted_at: string | null
}

type ProductRow = {
  id: string
  name: string
  description: string | null
  unit_price: number | string
  unit: string | null
  created_at: string
  deleted_at: string | null
}

type InvoiceRow = {
  id: string
  number: string
  document_type: DocumentType | null
  client_type: ClientType | null
  client_id: string | null
  client_snapshot: Client
  walkin_client: WalkinClient | null
  object_label: string | null
  reference: string | null
  date: string
  due_date: string | null
  lines: InvoiceLine[]
  subtotal: number | string
  discount: number | string
  vat_rate: number | string | null
  vat_amount: number | string
  total: number | string
  status: Invoice['status']
  notes: string | null
  payment_method: string | null
  payment_details: string | null
  created_at: string
  updated_at: string
  deleted_at: string | null
}

function asNumber(value: number | string | null | undefined): number {
  const parsed = typeof value === 'number' ? value : Number(value ?? 0)
  return Number.isFinite(parsed) ? parsed : 0
}

function clientPayload(client: Client) {
  return {
    id: client.id,
    name: client.name,
    phone: client.phone ?? null,
    email: client.email ?? null,
    address: client.address ?? null,
    nif: client.nif ?? null,
    created_at: client.createdAt,
    deleted_at: client.deletedAt ?? null,
    // La ligne n'est écrite qu'une fois l'upsert réussi.
    sync_status: 'synced',
  }
}

function productPayload(product: Product) {
  return {
    id: product.id,
    name: product.name,
    description: product.description ?? null,
    unit_price: product.unitPrice,
    unit: product.unit ?? null,
    created_at: product.createdAt,
    deleted_at: product.deletedAt ?? null,
    sync_status: 'synced',
  }
}

function invoicePayload(invoice: Invoice) {
  return {
    id: invoice.id,
    number: invoice.number,
    document_type: invoice.documentType,
    client_type: invoice.clientType,
    client_id: invoice.clientId ?? null,
    client_snapshot: invoice.clientSnapshot,
    walkin_client: invoice.walkinClient ?? null,
    object_label: invoice.objectLabel ?? null,
    reference: invoice.reference ?? null,
    date: invoice.date,
    due_date: invoice.dueDate ?? null,
    lines: invoice.lines,
    subtotal: invoice.subtotal,
    discount: invoice.discount,
    vat_rate: invoice.vatRate ?? 0,
    vat_amount: invoice.vatAmount,
    total: invoice.total,
    status: invoice.status,
    notes: invoice.notes ?? null,
    payment_method: invoice.paymentMethod ?? null,
    payment_details: invoice.paymentDetails ?? null,
    created_at: invoice.createdAt,
    updated_at: invoice.updatedAt,
    deleted_at: invoice.deletedAt ?? null,
    sync_status: 'synced',
  }
}

function invoiceHistoryPayload(entry: InvoiceHistory) {
  return {
    // Pas de `id` : la clé primaire distante reste un bigint local au serveur.
    // `entry_id` est l'identité partagée, générée hors ligne.
    entry_id: entry.remoteId,
    invoice_id: entry.invoiceId,
    action: entry.action,
    timestamp: entry.timestamp,
    user_id: entry.userId ?? null,
    user_email: entry.userEmail ?? null,
    changes: entry.changes ?? null,
    sync_status: 'synced',
  }
}

function clientFromRow(row: ClientRow): Client {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone ?? undefined,
    email: row.email ?? undefined,
    address: row.address ?? undefined,
    nif: row.nif ?? undefined,
    createdAt: row.created_at,
    deletedAt: row.deleted_at ?? undefined,
    syncStatus: 'synced',
  }
}

function productFromRow(row: ProductRow): Product {
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? undefined,
    unitPrice: asNumber(row.unit_price),
    unit: row.unit ?? undefined,
    createdAt: row.created_at,
    deletedAt: row.deleted_at ?? undefined,
    syncStatus: 'synced',
  }
}

function invoiceFromRow(row: InvoiceRow): Invoice {
  return {
    id: row.id,
    number: row.number,
    // Les lignes écrites avant la v3 n'ont pas ces colonnes : valeurs par défaut.
    documentType: row.document_type ?? 'invoice',
    clientType: row.client_type ?? 'registered',
    clientId: row.client_id ?? undefined,
    clientSnapshot: { ...row.client_snapshot, syncStatus: 'synced' },
    walkinClient: row.walkin_client ?? undefined,
    objectLabel: row.object_label ?? undefined,
    reference: row.reference ?? undefined,
    date: row.date.slice(0, 10),
    dueDate: row.due_date ? row.due_date.slice(0, 10) : undefined,
    lines: row.lines ?? [],
    subtotal: asNumber(row.subtotal),
    discount: asNumber(row.discount),
    vatRate: asNumber(row.vat_rate),
    vatAmount: asNumber(row.vat_amount),
    total: asNumber(row.total),
    status: row.status,
    notes: row.notes ?? undefined,
    paymentMethod: row.payment_method ?? undefined,
    paymentDetails: row.payment_details ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at ?? undefined,
    syncStatus: 'synced',
  }
}

async function pushPending<
  TKey extends string | number,
  T extends { id?: TKey; syncStatus: SyncStatus },
>(
  localTable: Table<T, TKey>,
  remoteTable: string,
  toPayload: (item: T) => Record<string, unknown>,
  options?: { onConflict?: string },
): Promise<Counts> {
  const pending = await localTable
    .where('syncStatus')
    .equals('pending')
    .toArray()

  let synced = 0
  let failed = 0

  for (const item of pending) {
    if (item.id === undefined) {
      failed += 1
      continue
    }

    try {
      const { error } = await supabase
        .from(remoteTable)
        .upsert(toPayload(item), options)
      if (error) {
        failed += 1
        continue
      }

      // Forme « callback » de update : évite le cast de Partial<T>,
      // que Dexie ne peut pas vérifier sur un paramètre générique.
      await localTable.update(item.id, (row) => {
        row.syncStatus = 'synced'
      })
      synced += 1
    } catch {
      // Réseau indisponible ou réponse inattendue : on laisse en pending.
      failed += 1
    }
  }

  return { synced, failed }
}

/**
 * Récupère les lignes distantes et les écrit en local.
 * Une ligne locale encore `pending` gagne : elle partira à la prochaine synchro.
 * Une ligne distante marquée `deleted_at` n'est jamais recréée en local ; sa
 * suppression est reportée sur la ligne locale équivalente (voir
 * `remoteDeletionPatch`), ce qui évite qu'une facture supprimée sur un appareil
 * réapparaisse sur un autre. Une ligne locale déjà supprimée n'est pas écrasée.
 *
 * Le journal (`invoice_history`) n'a ni `updated_at` ni suppression douce : il
 * est lu en entier puis fusionné par `historyPullCandidates`, qui écarte les
 * entrées déjà connues (`entry_id`) et celles poussées avant l'introduction de
 * cet identifiant. La policy de lecture le réserve aux administrateurs : un
 * compte secrétaire reçoit simplement zéro ligne.
 */
async function pullRemoteData(): Promise<number> {
  let pulled = 0

  const clients = await supabase.from('clients').select('*')
  if (clients.error) throw clients.error
  for (const row of (clients.data ?? []) as ClientRow[]) {
    const local = await db.clients.get(row.id)
    if (row.deleted_at) {
      const patch = remoteDeletionPatch(local, row.deleted_at)
      if (patch) {
        await db.clients.update(row.id, patch)
        pulled += 1
      }
      continue
    }
    if (local?.syncStatus === 'pending') continue
    // Les clients n'ont pas d'updated_at distant : created_at fait foi.
    if (local?.deletedAt && local.deletedAt > row.created_at) continue
    await db.clients.put(clientFromRow(row))
    pulled += 1
  }

  const products = await supabase.from('products').select('*')
  if (products.error) throw products.error
  for (const row of (products.data ?? []) as ProductRow[]) {
    const local = await db.products.get(row.id)
    if (row.deleted_at) {
      const patch = remoteDeletionPatch(local, row.deleted_at)
      if (patch) {
        await db.products.update(row.id, patch)
        pulled += 1
      }
      continue
    }
    if (local?.syncStatus === 'pending') continue
    if (local?.deletedAt && local.deletedAt > row.created_at) continue
    await db.products.put(productFromRow(row))
    pulled += 1
  }

  const invoices = await supabase.from('invoices').select('*')
  if (invoices.error) throw invoices.error
  for (const row of (invoices.data ?? []) as InvoiceRow[]) {
    const local = await db.invoices.get(row.id)
    if (row.deleted_at) {
      const patch = remoteDeletionPatch(local, row.deleted_at)
      if (patch) {
        await db.invoices.update(row.id, patch)
        pulled += 1
      }
      continue
    }
    if (local?.syncStatus === 'pending') continue
    if (local?.deletedAt && local.deletedAt > row.updated_at) continue
    await db.invoices.put(invoiceFromRow(row))
    pulled += 1
  }

  const history = await supabase.from('invoice_history').select('*')
  if (history.error) throw history.error
  const candidates = historyPullCandidates(
    await db.invoice_history.toArray(),
    (history.data ?? []) as RemoteHistoryRow[],
  )
  if (candidates.length > 0) {
    // `bulkAdd` et non `bulkPut` : la clé primaire locale est auto-incrémentée,
    // elle ne doit pas être imposée par la ligne distante.
    await db.invoice_history.bulkAdd(candidates)
    pulled += candidates.length
  }

  return pulled
}

/**
 * Synchronisation bidirectionnelle : pousse les `pending` puis récupère
 * les données distantes. Ne lève jamais : les échecs laissent le local intact.
 */
export async function syncPending(): Promise<SyncOutcome> {
  if (
    !import.meta.env.VITE_SUPABASE_URL ||
    !import.meta.env.VITE_SUPABASE_ANON_KEY
  ) {
    return {
      ok: false,
      synced: 0,
      pulled: 0,
      failed: 0,
      message: 'Supabase n’est pas configuré.',
    }
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      ok: false,
      synced: 0,
      pulled: 0,
      failed: 0,
      message: 'Hors ligne : synchronisation impossible.',
    }
  }

  const clients = await pushPending(db.clients, 'clients', clientPayload)
  const products = await pushPending(db.products, 'products', productPayload)
  const invoices = await pushPending(db.invoices, 'invoices', invoicePayload)
  // `entry_id` est la seule clé stable : un renvoi du même journal met à jour
  // la ligne existante au lieu d'en créer une seconde.
  const history = await pushPending(
    db.invoice_history,
    'invoice_history',
    invoiceHistoryPayload,
    { onConflict: 'entry_id' },
  )

  const synced =
    clients.synced + products.synced + invoices.synced + history.synced
  const failed =
    clients.failed + products.failed + invoices.failed + history.failed

  let pulled: number
  try {
    pulled = await pullRemoteData()
  } catch (err) {
    return {
      ok: false,
      synced,
      pulled: 0,
      failed,
      message:
        err instanceof Error
          ? `Récupération impossible : ${err.message}`
          : 'Récupération des données distantes impossible.',
    }
  }

  return {
    ok: failed === 0,
    synced,
    pulled,
    failed,
    message:
      failed === 0
        ? undefined
        : `${failed} enregistrement(s) n’ont pas pu être synchronisés.`,
  }
}
