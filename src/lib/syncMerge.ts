import type { InvoiceHistory, InvoiceHistoryAction, SyncStatus } from '../db/db'

/** Ces entrées de transition sont créées par PostgreSQL. */
export function isServerInvoiceHistory(entry: Pick<InvoiceHistory, 'action' | 'changes'>): boolean {
  if (['status_changed', 'auto_approved', 'cancelled'].includes(entry.action)) return true
  const fields = Object.keys(entry.changes ?? {})
  return entry.action === 'updated' && fields.length === 1 && fields[0] === 'status'
}

/** Écriture locale à appliquer quand la jumelle distante est supprimée. */
export type DeletionPatch = {
  deletedAt: string
  syncStatus: SyncStatus
}

/**
 * Décide quoi écrire en local quand la ligne distante du même id porte
 * `deleted_at` non nul.
 *
 * La suppression distante gagne, y compris sur une ligne locale encore
 * `pending` : ses modifications non poussées sont abandonnées puisqu'elles
 * visaient un enregistrement supprimé. Exception : une ligne locale déjà
 * supprimée n'est pas touchée, elle reste `pending` pour que sa propre
 * suppression parte au prochain push.
 *
 * `null` = ne rien écrire.
 */
export function remoteDeletionPatch(
  local: { deletedAt?: string } | undefined,
  remoteDeletedAt: string,
): DeletionPatch | null {
  if (!local || local.deletedAt) return null
  return { deletedAt: remoteDeletedAt, syncStatus: 'synced' }
}

/** Ligne de `public.invoice_history` telle que la renvoie PostgREST. */
export type RemoteHistoryRow = {
  entry_id: string
  invoice_id: string
  action: InvoiceHistoryAction
  timestamp: string
  user_id: string | null
  user_email: string | null
  changes: Record<string, unknown> | null
}

/**
 * `timestamptz` → ISO 8601. PostgREST renvoie `2026-12-08T18:25:01.044+00:00`,
 * l'API SQL `2026-12-08 18:25:01.044+00` : sans normalisation, le tri
 * `timestamp.localeCompare` du journal mélangerait deux formats.
 */
export function toIsoTimestamp(value: string): string {
  let normalized = value.trim().replace(' ', 'T')
  // Certaines sorties SQL abrègent le décalage (`+00`), que `Date.parse`
  // rejette : sans ce complément l'horodatage garderait son format d'origine.
  if (/[+-]\d{2}$/.test(normalized)) normalized += ':00'
  const ms = Date.parse(normalized)
  return Number.isNaN(ms) ? value : new Date(ms).toISOString()
}

/** Ligne distante → entrée locale (snake_case → camelCase). */
export function invoiceHistoryFromRow(row: RemoteHistoryRow): InvoiceHistory {
  return {
    remoteId: row.entry_id,
    invoiceId: row.invoice_id,
    action: row.action,
    timestamp: toIsoTimestamp(row.timestamp),
    userId: row.user_id ?? undefined,
    userEmail: row.user_email ?? undefined,
    changes: row.changes ?? undefined,
    syncStatus: 'synced',
  }
}

/** Clé naturelle d'une entrée : facture + action + horodatage (normalisé). */
function historyKey(entry: {
  invoiceId: string
  action: InvoiceHistoryAction
  timestamp: string
}): string {
  return `${entry.invoiceId}|${entry.action}|${toIsoTimestamp(entry.timestamp)}`
}

/**
 * Entrées distantes à écrire en local, dans l'ordre du serveur.
 *
 * - une entrée déjà connue par son `entry_id` est ignorée : une écriture locale
 *   encore `pending` n'est donc jamais écrasée par sa jumelle distante ;
 * - une entrée de même clé naturelle (facture + action + horodatage) est
 *   ignorée aussi : c'est le cas des journaux poussés avant l'introduction de
 *   `entry_id`, que le serveur a renumérotés.
 */
export function historyPullCandidates(
  local: InvoiceHistory[],
  rows: RemoteHistoryRow[],
): InvoiceHistory[] {
  const knownRemoteIds = new Set(
    local.map((entry) => entry.remoteId).filter(Boolean),
  )
  const knownKeys = new Set(local.map(historyKey))
  const candidates: InvoiceHistory[] = []

  for (const row of rows) {
    if (!row.entry_id || knownRemoteIds.has(row.entry_id)) continue

    const entry = invoiceHistoryFromRow(row)
    const key = historyKey(entry)
    if (knownKeys.has(key)) continue

    knownRemoteIds.add(row.entry_id)
    knownKeys.add(key)
    candidates.push(entry)
  }

  return candidates
}
