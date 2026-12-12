import type { ClientType, DocumentType } from '../db/db'

/**
 * Brouillon de facture conservé dans `localStorage` (ticket 74).
 *
 * Seules les données métier sont sérialisées : jamais de signature, de cachet
 * ni d'identifiant de session. La version permet d'ignorer proprement un
 * brouillon écrit par une ancienne mise en page du formulaire.
 */
export const DRAFT_VERSION = 1
export const NEW_INVOICE_DRAFT_KEY = 'invoice-draft-new'

export type DraftLine = {
  key: string
  productId: string
  description: string
  quantity: string
  unitPrice: string
}

export type InvoiceDraft = {
  version: number
  savedAt: string
  documentType: DocumentType
  clientType: ClientType
  clientId: string
  walkinName: string
  walkinPhone: string
  walkinNif: string
  date: string
  remindersEnabled?: boolean
  reminderOffsets?: number[]
  dueDate: string
  objectLabel: string
  reference: string
  lines: DraftLine[]
  discount: string
  vatRate: string
  notes: string
  paymentMethod: string
  paymentDetails: string
}

/** Sous-ensemble de `Storage` utilisé : facilite les tests et le repli mémoire. */
export type DraftStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

export function invoiceDraftKey(invoiceId?: string): string {
  return invoiceId ? `invoice-draft-${invoiceId}` : NEW_INVOICE_DRAFT_KEY
}

const DOCUMENT_TYPES: DocumentType[] = ['invoice', 'proforma']
const CLIENT_TYPES: ClientType[] = ['registered', 'walkin']

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function parseLine(value: unknown): DraftLine | null {
  if (!isRecord(value)) return null
  const key = text(value.key)
  if (!key) return null
  return {
    key,
    productId: text(value.productId),
    description: text(value.description),
    quantity: text(value.quantity),
    unitPrice: text(value.unitPrice),
  }
}

/**
 * Relit un brouillon sérialisé. Toute entrée illisible, incomplète ou d'une
 * autre version renvoie `null` : mieux vaut un formulaire vide qu'un état
 * partiellement restauré.
 */
export function parseInvoiceDraft(raw: string | null): InvoiceDraft | null {
  if (!raw) return null

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return null
  }

  if (!isRecord(parsed)) return null
  if (parsed.version !== DRAFT_VERSION) return null

  const rawLines = Array.isArray(parsed.lines) ? parsed.lines : []
  const lines = rawLines.map(parseLine)
  if (lines.some((line) => line === null)) return null

  const documentType = DOCUMENT_TYPES.includes(parsed.documentType as DocumentType)
    ? (parsed.documentType as DocumentType)
    : 'invoice'
  const clientType = CLIENT_TYPES.includes(parsed.clientType as ClientType)
    ? (parsed.clientType as ClientType)
    : 'registered'

  return {
    version: DRAFT_VERSION,
    savedAt: text(parsed.savedAt),
    documentType,
    clientType,
    clientId: text(parsed.clientId),
    walkinName: text(parsed.walkinName),
    walkinPhone: text(parsed.walkinPhone),
    walkinNif: text(parsed.walkinNif),
    date: text(parsed.date),
    ...(typeof parsed.remindersEnabled === 'boolean' && { remindersEnabled: parsed.remindersEnabled }),
    ...(Array.isArray(parsed.reminderOffsets) && { reminderOffsets: parsed.reminderOffsets.filter((n): n is number => typeof n === 'number') }),
    dueDate: text(parsed.dueDate),
    objectLabel: text(parsed.objectLabel),
    reference: text(parsed.reference),
    lines: lines as DraftLine[],
    discount: text(parsed.discount),
    vatRate: text(parsed.vatRate),
    notes: text(parsed.notes),
    paymentMethod: text(parsed.paymentMethod),
    paymentDetails: text(parsed.paymentDetails),
  }
}

/** Lit le brouillon et supprime une entrée corrompue ou obsolète. */
export function readInvoiceDraft(
  storage: DraftStorage,
  key: string,
): InvoiceDraft | null {
  let raw: string | null
  try {
    raw = storage.getItem(key)
  } catch {
    return null
  }

  const draft = parseInvoiceDraft(raw)
  if (raw && !draft) clearInvoiceDraft(storage, key)
  return draft
}

/** `false` si le stockage refuse l'écriture (quota, navigation privée). */
export function writeInvoiceDraft(
  storage: DraftStorage,
  key: string,
  draft: InvoiceDraft,
): boolean {
  try {
    storage.setItem(key, JSON.stringify(draft))
    return true
  } catch {
    return false
  }
}

export function clearInvoiceDraft(storage: DraftStorage, key: string): void {
  try {
    storage.removeItem(key)
  } catch {
    // Stockage indisponible : rien à nettoyer.
  }
}

/**
 * Un formulaire vierge ne mérite pas d'être conservé : sans ce filtre, chaque
 * visite de « Nouvelle facture » afficherait le bandeau de restauration.
 */
export function isDraftWorthSaving(draft: InvoiceDraft): boolean {
  if (
    draft.dueDate ||
    draft.objectLabel.trim() ||
    draft.reference.trim() ||
    draft.notes.trim()
  ) {
    return true
  }
  if (draft.clientId || draft.walkinName.trim()) return true

  return draft.lines.some(
    (line) =>
      line.description.trim() || line.unitPrice.trim() || line.productId,
  )
}
