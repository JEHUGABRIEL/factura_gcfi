import { readId, reminderSettings } from './reminders'
import type { Table } from 'dexie'
import { claimLocalWorkspace, db } from '../db/db'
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
import { historyPullCandidates, isServerInvoiceHistory, remoteDeletionPatch, toIsoTimestamp } from './syncMerge'
import type { RemoteHistoryRow } from './syncMerge'

export type SyncOutcome = {
  ok: boolean
  synced: number
  pulled: number
  failed: number
  message?: string
}

type Counts = { synced: number; failed: number; message?: string }

function syncError(error: unknown): string {
  if (error && typeof error === 'object' && 'message' in error && typeof error.message === 'string') {
    const code = 'code' in error && typeof error.code === 'string' ? error.code + ' — ' : ''
    return code + error.message
  }
  return 'Erreur de synchronisation inconnue.'
}

type ClientRow = {
  id: string
  name: string
  phone: string | null
  whatsapp_phone: string | null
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
  reminders_enabled: boolean
  reminder_offsets: number[]
  reminders_sent: Invoice['remindersSent']
  due_date: string | null
  lines: InvoiceLine[]
  subtotal: number | string
  discount: number | string
  vat_rate: number | string | null
  vat_amount: number | string
  total: number | string
  payment_base_status?: Invoice['paymentBaseStatus']
  status: Invoice['status']
  notes: string | null
  payment_method: string | null
  payment_details: string | null
  // Circuit de validation (ticket 73). Absentes des lignes écrites avant la
  // migration : le typage les rend nullables et le mapping les ignore alors.
  approval_requested_at: string | null
  approval_requested_by: string | null
  approved_at: string | null
  cancelled_at: string | null
  cancelled_by: string | null
  cancellation_reason: string | null
  approved_by: string | null
  rejection_reason: string | null
  sent_at: string | null
  sent_by: string | null
  sent_channel: string | null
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
    whatsapp_phone: client.whatsappPhone ?? null,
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
  const settings = reminderSettings(invoice.dueDate, invoice.remindersEnabled, invoice.reminderOffsets)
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
    reminders_enabled: settings.remindersEnabled,
    reminder_offsets: settings.reminderOffsets,
    reminders_sent: invoice.remindersSent ?? [],
    due_date: invoice.dueDate ?? null,
    lines: invoice.lines,
    subtotal: invoice.subtotal,
    discount: invoice.discount,
    vat_rate: invoice.vatRate ?? 0,
    vat_amount: invoice.vatAmount,
    total: invoice.total,
    status: invoice.paymentSourceStatus ?? invoice.status,
    notes: invoice.notes ?? null,
    payment_method: invoice.paymentMethod ?? null,
    payment_details: invoice.paymentDetails ?? null,
    approval_requested_at: invoice.approvalRequestedAt ?? null,
    approval_requested_by: invoice.approvalRequestedBy ?? null,
    approved_at: invoice.approvedAt ?? null,
    cancelled_at: invoice.cancelledAt ?? null,
    cancelled_by: invoice.cancelledBy ?? null,
    cancellation_reason: invoice.cancellationReason ?? null,
    approved_by: invoice.approvedBy ?? null,
    rejection_reason: invoice.rejectionReason ?? null,
    sent_at: invoice.sentAt ?? null,
    sent_by: invoice.sentBy ?? null,
    sent_channel: invoice.sentChannel ?? null,
    created_at: invoice.createdAt,
    updated_at: invoice.updatedAt,
    deleted_at: invoice.deletedAt ?? null,
    sync_status: 'synced',
  }
}

function invoiceHistoryPayload(entry: InvoiceHistory) {
  const changes = entry.changes ? { ...entry.changes } : undefined
  // Une ancienne version pouvait joindre le statut aux changements métier.
  if (changes) delete changes.status
  return {
    // Pas de `id` : la clé primaire distante reste un bigint local au serveur.
    // `entry_id` est l'identité partagée, générée hors ligne.
    entry_id: entry.remoteId,
    invoice_id: entry.invoiceId,
    action: entry.action,
    timestamp: entry.timestamp,
    user_id: entry.userId ?? null,
    user_email: entry.userEmail ?? null,
    changes: changes ?? null,
    sync_status: 'synced',
  }
}

function clientFromRow(row: ClientRow): Client {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone ?? undefined,
    whatsappPhone: row.whatsapp_phone ?? undefined,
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
    ...reminderSettings(row.due_date ?? undefined, row.reminders_enabled, row.reminder_offsets),
    remindersSent: row.reminders_sent ?? [],
    dueDate: row.due_date ? row.due_date.slice(0, 10) : undefined,
    lines: row.lines ?? [],
    subtotal: asNumber(row.subtotal),
    discount: asNumber(row.discount),
    vatRate: asNumber(row.vat_rate),
    vatAmount: asNumber(row.vat_amount),
    total: asNumber(row.total),
    status: row.status,
    paymentBaseStatus: row.payment_base_status,
    notes: row.notes ?? undefined,
    paymentMethod: row.payment_method ?? undefined,
    paymentDetails: row.payment_details ?? undefined,
    approvalRequestedAt: row.approval_requested_at ?? undefined,
    approvalRequestedBy: row.approval_requested_by ?? undefined,
    approvedAt: row.approved_at ?? undefined,
    cancelledAt: row.cancelled_at ?? undefined,
    cancelledBy: row.cancelled_by ?? undefined,
    cancellationReason: row.cancellation_reason ?? undefined,
    approvedBy: row.approved_by ?? undefined,
    rejectionReason: row.rejection_reason ?? undefined,
    sentAt: row.sent_at ?? undefined,
    sentBy: row.sent_by ?? undefined,
    sentChannel: row.sent_channel ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at ?? undefined,
    syncStatus: 'synced',
  }
}

async function pushInvoices(): Promise<Counts> {
  const pending = await db.invoices.where('syncStatus').equals('pending').toArray()
  const result: Counts = { synced: 0, failed: 0 }
  if (!pending.length) return result
  const { data: { session } } = await supabase.auth.getSession()
  for (const invoice of pending) {
    try {
      if (!invoice.id || !session) throw new Error('Session ou identifiant absent.')
      const writes = [...(invoice.pendingStatusWrites ?? []), invoice]
      for (const [index, step] of writes.entries()) {
        if (step.transitionUserId && step.transitionUserId !== session.user.id) {
          throw new Error('Cette transition appartient à une autre session.')
        }
        const payload = invoicePayload(step)
        const remote = supabase.from('invoices')
        const { data: existing, error: readError } = await remote.select('*')
          .eq('id', invoice.id).maybeSingle()
        if (readError) throw readError
        const server = existing ? invoiceFromRow(existing as InvoiceRow) : undefined
        const expectedStatus = step.transitionFrom ?? payload.status
        let alreadyApplied = existing?.status === payload.status &&
          Date.parse(existing.updated_at) === Date.parse(step.updatedAt)
        if (server && !alreadyApplied) {
          alreadyApplied = !server.deletedAt && writes.slice(index).some(candidate => {
            if (candidate.transitionUserId && candidate.transitionUserId !== session.user.id) return false
            return matchesServerWrite(candidate, server) &&
              (candidate === step || Date.parse(candidate.updatedAt) === Date.parse(server.updatedAt))
          })
          if (!alreadyApplied && (server.status !== expectedStatus || (server.deletedAt && !step.deletedAt))) {
            await db.invoices.update(invoice.id, current => {
              if (current.updatedAt === invoice.updatedAt && current.status === invoice.status && current.syncStatus === 'pending') {
                current.syncConflict = { remoteStatus: server.status, remoteUpdatedAt: server.updatedAt }
              }
            })
            throw new Error('Le statut a changé sur le serveur. Ouvrez la fiche pour résoudre le conflit.')
          }
        }
        // Réponse perdue après commit : reconnaître le même instant PostgreSQL.
        if (!alreadyApplied) {
          const workflowUpdate = {
            status: payload.status,
            approval_requested_at: payload.approval_requested_at,
            approval_requested_by: payload.approval_requested_by,
            updated_at: payload.updated_at,
            sync_status: payload.sync_status,
          }
          // Les transitions d’approbation laissent intact le contenu du document.
          const update = step.status === 'cancelled' && step.cancelledAt
            ? { status: payload.status, updated_at: payload.updated_at, cancelled_at: payload.cancelled_at,
                cancelled_by: payload.cancelled_by, cancellation_reason: payload.cancellation_reason }
            : step.status === 'converted' && step.transitionFrom
              ? { status: payload.status, updated_at: payload.updated_at }
            : step.transitionFrom === 'pending_approval'
            ? {
                ...workflowUpdate,
                approved_at: payload.approved_at,
                approved_by: payload.approved_by,
                rejection_reason: payload.rejection_reason,
                client_id: payload.client_id,
                deleted_at: payload.deleted_at,
              }
            : step.transitionFrom === 'ready' && step.status === 'pending_approval'
              ? workflowUpdate
              : { ...payload, reminders_sent: undefined }
          const write = existing
            ? remote.update(update).eq('id', invoice.id).eq('updated_at', existing.updated_at)
            : remote.insert(payload)
          const { data: saved, error } = await write.select('id').maybeSingle()
          if (error) throw error
          if (!saved) throw new Error('La facture a changé pendant la synchronisation ou vos droits ne permettent pas cette modification.')
        }
        // Retirer chaque étape confirmée, même si une autre étape échoue.
        await db.invoices.update(invoice.id, current => {
          const first = current.pendingStatusWrites?.[0]
          if (first && first.updatedAt === step.updatedAt && first.status === step.status) {
            current.pendingStatusWrites?.shift()
          } else if (!first && current.updatedAt === step.updatedAt && current.status === step.status) {
            current.syncStatus = 'synced'
            delete current.paymentSourceStatus
            delete current.transitionFrom
            delete current.transitionUserId
            delete current.syncConflict
          }
        })
      }
      result.synced += 1
    } catch (error) {
      result.message ??= 'Facture ' + invoice.number + ' — ' + syncError(error)
      result.failed += 1
    }
  }
  return result
}

function stableJson(value: unknown): string {
  return JSON.stringify(value, (_key, item: unknown) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return item
    return Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b)))
  })
}

/** Compare le contenu et la décision, indépendamment des horodatages générés à la synchronisation. */
function matchesServerWrite(local: Invoice, server: Invoice): boolean {
  function comparable(invoice: Invoice) {
    const payload = invoicePayload(invoice)
    return {
      ...payload,
      client_snapshot: { ...payload.client_snapshot, syncStatus: undefined },
      updated_at: undefined,
      sync_status: undefined,
      reminders_sent: undefined,
      approval_requested_at: undefined,
      created_at: toIsoTimestamp(payload.created_at),
      approved_at: payload.approved_at && toIsoTimestamp(payload.approved_at),
      cancelled_at: payload.cancelled_at && toIsoTimestamp(payload.cancelled_at),
      sent_at: payload.sent_at && toIsoTimestamp(payload.sent_at),
      deleted_at: payload.deleted_at && toIsoTimestamp(payload.deleted_at),
    }
  }
  return stableJson(comparable(local)) === stableJson(comparable(server))
}

export async function replaceInvoiceWithServerVersion(invoice: Invoice): Promise<void> {
  const { data: { session } } = await supabase.auth.getSession()
  if (!invoice.id || !invoice.syncConflict || !session || !(await claimLocalWorkspace(session.user.id))) {
    throw new Error('Reconnectez-vous pour récupérer la version serveur.')
  }
  const id = invoice.id
  const { data, error } = await supabase.from('invoices').select('*').eq('id', id).maybeSingle()
  if (error) throw error
  if (!data) throw new Error('La facture est introuvable sur le serveur.')
  const server = invoiceFromRow(data as InvoiceRow)
  await db.transaction('rw', db.invoices, db.payments, async () => {
    const current = await db.invoices.get(id)
    if (!current?.syncConflict || current.updatedAt !== invoice.updatedAt || current.status !== invoice.status) {
      throw new Error('La facture locale a changé. Vérifiez sa fiche avant de réessayer.')
    }
    const pendingPayment = await db.payments.where('invoiceId').equals(id)
      .filter(payment => payment.syncStatus === 'pending').first()
    if (pendingPayment) throw new Error('Synchronisez le paiement en attente avant de résoudre ce conflit.')
    await db.invoices.put(server)
  })
}

async function pushPending<
  TKey extends string | number,
  T extends { id?: TKey; syncStatus: SyncStatus },
>(
  localTable: Table<T, TKey>,
  remoteTable: string,
  toPayload: (item: T) => Record<string, unknown>,
  options?: { onConflict?: string; ignoreDuplicates?: boolean },
  include: (item: T) => boolean = () => true,
  write?: (payload: Record<string, unknown>) => Promise<void>,
): Promise<Counts> {
  const pending = await localTable
    .where('syncStatus')
    .equals('pending')
    .filter(include)
    .toArray()

  let synced = 0
  let failed = 0
  let message: string | undefined

  for (const item of pending) {
    if (item.id === undefined) {
      failed += 1
      continue
    }

    try {
      const payload = toPayload(item)
      if (write) {
        await write(payload)
      } else {
        const { error } = await supabase.from(remoteTable).upsert(payload, options)
        if (error) throw error
      }

      // Forme « callback » de update : évite le cast de Partial<T>,
      // que Dexie ne peut pas vérifier sur un paramètre générique.
      await localTable.update(item.id, (row) => {
        if ('updatedAt' in row && 'updatedAt' in item && row.updatedAt !== item.updatedAt) return
        if ('deletedAt' in row && !('deletedAt' in item)) return
        row.syncStatus = 'synced'
      })
      synced += 1
    } catch (error) {
      message ??= remoteTable + ' — ' + syncError(error)
      // Réseau indisponible ou réponse inattendue : on laisse en pending.
      failed += 1
    }
  }

  return { synced, failed, message }
}

async function insertInvoiceHistory(payload: Record<string, unknown>): Promise<void> {
  // Un ON CONFLICT ciblé exige la lecture des lignes, réservée aux admins.
  const { error } = await supabase.from('invoice_history').insert(payload)
  if (!error) return
  // Une réponse perdue peut provoquer un renvoi de la même entrée.
  if (error.code === '23505' && error.message.includes('"invoice_history_entry_id_key"')) return
  throw error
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
      if (local?.syncConflict && local.syncStatus === 'pending') continue
      const patch = remoteDeletionPatch(local, row.deleted_at)
      if (patch) {
        await db.invoices.update(row.id, patch)
        pulled += 1
      }
      continue
    }
    if (local?.syncStatus === 'pending') continue
    if (local?.deletedAt && local.deletedAt > row.updated_at) continue
    // Un paiement encore local conserve son effet sur le statut affiché.
    const pendingPayment = await db.payments.where('invoiceId').equals(row.id)
      .filter(payment => payment.syncStatus === 'pending').first()
    const remoteInvoice = invoiceFromRow(row)
    if (local && pendingPayment && ['approved','sent','partial','paid'].includes(remoteInvoice.status)) {
      remoteInvoice.status = local.status
      remoteInvoice.paymentBaseStatus = local.paymentBaseStatus
    }
    await db.invoices.put(remoteInvoice)
    pulled += 1
  }

  const batchSize = 500
  for (let start = 0; ; start += batchSize) {
    const result = await supabase.from('payments').select('*').order('id').range(start, start + batchSize - 1)
    if (result.error) throw result.error
    await db.transaction('rw', db.payments, async () => {
      for (const row of result.data) {
        if ((await db.payments.get(row.id))?.syncStatus === 'pending') continue
        await db.payments.put({ id: row.id, invoiceId: row.invoice_id, amount: Number(row.amount), date: row.date,
          paymentMethod: row.payment_method, reference: row.reference ?? undefined, notes: row.notes ?? undefined,
          userId: row.user_id, createdAt: row.created_at, updatedAt: row.updated_at, deletedAt: row.deleted_at ?? undefined, syncStatus: 'synced' })
        pulled++
      }
    })
    if (result.data.length < batchSize) break
  }
  for (let start = 0; ; start += batchSize) {
    const reads = await supabase.from('reminder_reads').select('user_id,invoice_id,offset_days,read_at')
      .order('invoice_id').order('offset_days').range(start, start + batchSize - 1)
    if (reads.error) throw reads.error
    await db.reminder_reads.bulkPut(reads.data.map(r => ({
      id: readId(r.user_id, r.invoice_id, r.offset_days), invoiceId: r.invoice_id,
      userId: r.user_id, offset: r.offset_days, readAt: r.read_at, syncStatus: 'synced',
    })))
    pulled += reads.data.length
    if (reads.data.length < batchSize) break
  }
  const history = await supabase.from('invoice_history').select('*')
  if (history.error) throw history.error
  // Les anciens clients créaient eux-mêmes les lignes de transition. Conserver
  // leurs traces locales, en distinguant les entrées confirmées par le serveur.
  const confirmedIds = new Set((history.data ?? []).map(row => row.entry_id))
  await db.invoice_history.where('syncStatus').equals('pending')
    .filter(isServerInvoiceHistory)
    .modify(entry => { entry.syncStatus = confirmedIds.has(entry.remoteId) ? 'synced' : 'failed' })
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
let activeSync: Promise<SyncOutcome> | undefined

export function syncPending(): Promise<SyncOutcome> {
  if (!activeSync) activeSync = runSync().finally(() => { activeSync = undefined })
  return activeSync
}

async function runSync(): Promise<SyncOutcome> {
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

  const { data: { session }, error: sessionError } = await supabase.auth.getSession()
  if (!session || sessionError) {
    return { ok: false, synced: 0, pulled: 0, failed: 0, message: 'Reconnectez-vous pour synchroniser les données en attente.' }
  }
  if (!(await claimLocalWorkspace(session.user.id))) {
    return {
      ok: false, synced: 0, pulled: 0, failed: 0,
      message: 'Les données locales appartiennent à un autre compte Factura.',
    }
  }
  const clients = await pushPending(db.clients, 'clients', clientPayload)
  const products = await pushPending(db.products, 'products', productPayload)
  const invoices = await pushInvoices()
  const payments = await pushPending(db.payments, 'payments', p => ({
    id: p.id, invoice_id: p.invoiceId, amount: p.amount, date: p.date, payment_method: p.paymentMethod,
    reference: p.reference ?? null, notes: p.notes ?? null, user_id: p.userId,
    created_at: p.createdAt, updated_at: p.updatedAt, deleted_at: p.deletedAt ?? null, sync_status: 'synced',
  }))
  const history = await pushPending(
    db.invoice_history,
    'invoice_history',
    invoiceHistoryPayload,
    undefined,
    entry => !isServerInvoiceHistory(entry),
    insertInvoiceHistory,
  )
  const reads = await pushPending(db.reminder_reads, 'reminder_reads', r => ({
    user_id: r.userId, invoice_id: r.invoiceId, offset_days: r.offset, read_at: r.readAt,
  }), { onConflict: 'user_id,invoice_id,offset_days', ignoreDuplicates: true }, r => r.userId === session?.user.id)

  const synced =
    payments.synced + reads.synced + clients.synced + products.synced + invoices.synced + history.synced
  const failed =
    payments.failed + reads.failed + clients.failed + products.failed + invoices.failed + history.failed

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
        `Récupération impossible : ${syncError(err)}`,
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
        : [clients, products, invoices, payments, history, reads].find(result => result.message)?.message ??
          `${failed} enregistrement(s) n’ont pas pu être synchronisés.`,
  }
}
