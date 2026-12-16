import { HttpError } from '../_shared/http.ts'
import type { StaffContext } from '../_shared/auth.ts'
import type { HelpDataQuery } from '../_shared/factura-help.ts'

type InvoiceRow = {
  number: string | null
  reference: string | null
  document_type: string | null
  status: string | null
  total: number | string | null
  date: string | null
  due_date: string | null
  approved_at: string | null
  sent_at: string | null
  rejection_reason: string | null
}

const INVOICE_COLUMNS =
  'number, reference, document_type, status, total, date, due_date, approved_at, sent_at, rejection_reason'

const STATUS_LABELS: Record<string, string> = {
  draft: 'Brouillon',
  pending_approval: 'En attente d’approbation',
  approved: 'Approuvée',
  rejected: 'Rejetée',
  sent: 'Envoyée',
  paid: 'Payée',
  partial: 'Partielle',
  cancelled: 'Annulée',
  converted: 'Convertie',
}

function statusLabel(status: string | null): string {
  return (status && STATUS_LABELS[status]) || status || 'Statut inconnu'
}

function amount(value: number | string | null | undefined): number {
  const number = Number(value ?? 0)
  return Number.isFinite(number) ? number : 0
}

function fcfa(value: number): string {
  return `${Math.round(value).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} FCFA`
}

function shortDate(value: string | null | undefined): string {
  if (!value) return ''
  const [year, month, day] = value.slice(0, 10).split('-')
  return year && month && day ? `${day}/${month}/${year}` : value
}

function banguiMonth(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Bangui',
    year: 'numeric',
    month: '2-digit',
  }).format(now)
}

function isInvoice(row: InvoiceRow): boolean {
  return row.document_type !== 'proforma'
}

function isProforma(row: InvoiceRow): boolean {
  return row.document_type === 'proforma'
}

function plural(count: number, singular: string, pluralText = `${singular}s`): string {
  return `${count} ${count > 1 ? pluralText : singular}`
}

async function loadActiveInvoices(ctx: StaffContext): Promise<InvoiceRow[]> {
  const { data, error } = await ctx.caller
    .from('invoices')
    .select(INVOICE_COLUMNS)
    .is('deleted_at', null)

  if (error) throw new HttpError(500, 'Lecture des factures impossible.')
  return (data ?? []) as InvoiceRow[]
}

async function countActive(ctx: StaffContext, table: 'clients' | 'products'): Promise<number> {
  const { data, error } = await ctx.caller
    .from(table)
    .select('id')
    .is('deleted_at', null)

  if (error) throw new HttpError(500, 'Lecture des données impossible.')
  return (data ?? []).length
}

async function summary(ctx: StaffContext): Promise<string> {
  const [invoices, clients, products] = await Promise.all([
    loadActiveInvoices(ctx),
    countActive(ctx, 'clients'),
    countActive(ctx, 'products'),
  ])

  const factures = invoices.filter(isInvoice)
  const proformas = invoices.filter(isProforma)
  const count = (status: string, rows: InvoiceRow[]) =>
    rows.filter((row) => row.status === status).length

  const unpaid = factures.filter((row) => row.status === 'sent' || row.status === 'partial')
  const unpaidTotal = unpaid.reduce((sum, row) => sum + amount(row.total), 0)
  const month = banguiMonth()
  const paidThisMonth = factures.filter(
    (row) => row.status === 'paid' && (row.date ?? '').slice(0, 7) === month,
  )
  const paidThisMonthTotal = paidThisMonth.reduce((sum, row) => sum + amount(row.total), 0)
  const openProformas = proformas.filter(
    (row) => row.status !== 'converted' && row.status !== 'cancelled',
  )

  return [
    `Factures actives : ${factures.length} (${plural(count('draft', factures), 'brouillon', 'brouillons')}, ${plural(count('pending_approval', factures), 'en attente d’approbation')}, ${plural(count('approved', factures), 'approuvée', 'approuvées')}, ${plural(count('sent', factures), 'envoyée', 'envoyées')}, ${plural(count('paid', factures), 'payée', 'payées')}, ${plural(count('partial', factures), 'partielle', 'partielles')}, ${plural(count('rejected', factures), 'rejetée', 'rejetées')}).`,
    `Impayés (envoyées ou partielles) : ${plural(unpaid.length, 'facture')}, ${fcfa(unpaidTotal)} au total.`,
    `Chiffre d’affaires payé ce mois : ${fcfa(paidThisMonthTotal)} (${plural(paidThisMonth.length, 'facture')}).`,
    `Proformas ouvertes : ${openProformas.length}. Clients actifs : ${clients}. Produits actifs : ${products}.`,
  ].join('\n')
}

async function unpaid(ctx: StaffContext): Promise<string> {
  const { data, error } = await ctx.caller
    .from('invoices')
    .select(INVOICE_COLUMNS)
    .in('status', ['sent', 'partial'])
    .eq('document_type', 'invoice')
    .is('deleted_at', null)

  if (error) throw new HttpError(500, 'Lecture des factures impossible.')
  const rows = ((data ?? []) as InvoiceRow[]).sort((a, b) => {
    const dueA = a.due_date ?? '9999-12-31'
    const dueB = b.due_date ?? '9999-12-31'
    return dueA.localeCompare(dueB) || (a.number ?? '').localeCompare(b.number ?? '')
  })

  if (rows.length === 0) {
    return 'Aucune facture impayée (statut « Envoyée » ou « Partielle ») n’est enregistrée.'
  }

  const total = rows.reduce((sum, row) => sum + amount(row.total), 0)
  const shown = rows.slice(0, 8)
  const lines = shown.map((row) => {
    const due = row.due_date ? ` — échéance ${shortDate(row.due_date)}` : ''
    return `- ${row.number ?? 'Numéro inconnu'} : ${statusLabel(row.status)}, ${fcfa(amount(row.total))}${due}`
  })
  if (rows.length > shown.length) {
    lines.push(`- … et ${rows.length - shown.length} autre(s) facture(s) ; ouvrez « Factures » pour la liste complète.`)
  }
  return `Factures impayées : ${plural(rows.length, 'facture')} pour un total de ${fcfa(total)}.\n${lines.join('\n')}`
}

async function pendingApprovals(ctx: StaffContext): Promise<string> {
  const { data, error } = await ctx.caller
    .from('invoices')
    .select(INVOICE_COLUMNS)
    .eq('status', 'pending_approval')
    .is('deleted_at', null)

  if (error) throw new HttpError(500, 'Lecture des factures impossible.')
  const rows = (data ?? []) as InvoiceRow[]
  if (rows.length === 0) return 'Aucune facture en attente d’approbation.'

  const lines = rows.map((row) =>
    `- ${row.number ?? 'Numéro inconnu'} : ${fcfa(amount(row.total))}${row.due_date ? `, échéance ${shortDate(row.due_date)}` : ''}`,
  )
  return `Factures en attente d’approbation : ${plural(rows.length, 'facture')}.\n${lines.join('\n')}`
}

function escapeLike(value: string): string {
  return value.replace(/[%_\\]/g, '\\$&')
}

async function findInvoices(
  ctx: StaffContext,
  column: 'number' | 'reference',
  operator: 'eq' | 'like' | 'ilike',
  value: string,
): Promise<InvoiceRow[]> {
  const base = ctx.caller.from('invoices').select(INVOICE_COLUMNS)
  const filtered = operator === 'eq'
    ? base.eq(column, value)
    : operator === 'like'
      ? base.like(column, value)
      : base.ilike(column, value)
  const { data, error } = await filtered.is('deleted_at', null).limit(5)

  if (error) throw new HttpError(500, 'Lecture des factures impossible.')
  return (data ?? []) as InvoiceRow[]
}

async function lookupInvoice(ctx: StaffContext, rawQuery: string): Promise<string> {
  const query = rawQuery.trim().replace(/\s+/g, '').toUpperCase()
  if (!query || query.length > 60) throw new HttpError(400, 'Référence de facture invalide.')

  let rows: InvoiceRow[]
  if (/^N°\d+\/D-GCFI\/\d{2}$/.test(query)) {
    rows = await findInvoices(ctx, 'reference', 'eq', query)
  } else if (/^N°\d+\/\d{4}\/\d{2}-GCFI$/.test(query)) {
    rows = await findInvoices(ctx, 'number', 'eq', query)
  } else if (/^N°\d+$/.test(query)) {
    rows = await findInvoices(ctx, 'number', 'like', `${escapeLike(query)}/%`)
  } else if (/^\d+$/.test(query)) {
    rows = await findInvoices(ctx, 'number', 'like', `N°${query}/%`)
    if (rows.length === 0) {
      rows = await findInvoices(ctx, 'reference', 'like', `N°${query.padStart(4, '0')}/D-GCFI/%`)
    }
  } else if (/^N°\d+\/\d{4}$/.test(query)) {
    rows = await findInvoices(ctx, 'number', 'like', `${escapeLike(query)}/%`)
  } else {
    rows = await findInvoices(ctx, 'number', 'ilike', `%${escapeLike(query)}%`)
  }

  if (rows.length === 0) {
    return `Aucune facture active ne correspond à « ${rawQuery.trim().slice(0, 60)} ». Vérifiez le numéro (ex. N°12/1512/26-GCFI) ou la référence (ex. N°0012/D-GCFI/26).`
  }

  const lines = rows.map((row) => {
    const parts = [
      `${isProforma(row) ? 'Proforma' : 'Facture'} ${row.number ?? 'sans numéro'}`,
      `statut « ${statusLabel(row.status)} »`,
      `total ${fcfa(amount(row.total))}`,
    ]
    if (row.reference) parts.push(`référence ${row.reference}`)
    if (row.date) parts.push(`date ${shortDate(row.date)}`)
    if (row.due_date) parts.push(`échéance ${shortDate(row.due_date)}`)
    if (row.approved_at) parts.push(`approuvée le ${shortDate(row.approved_at)}`)
    if (row.sent_at) parts.push(`envoyée le ${shortDate(row.sent_at)}`)
    if (row.rejection_reason) parts.push(`motif du rejet : ${row.rejection_reason.slice(0, 200)}`)
    return `- ${parts.join(', ')}.`
  })
  const intro = rows.length === 1
    ? 'Résultat :'
    : `${rows.length} factures actives correspondent à « ${rawQuery.trim().slice(0, 60)} » :`
  return `${intro}\n${lines.join('\n')}`
}

/** Outils de lecture stricte : aucune écriture, jamais de transmission à Gemini. */
export async function answerDataQuery(ctx: StaffContext, query: HelpDataQuery): Promise<string> {
  switch (query.kind) {
    case 'summary':
      return summary(ctx)
    case 'unpaid':
      return unpaid(ctx)
    case 'pending-approvals':
      return pendingApprovals(ctx)
    case 'invoice':
      return lookupInvoice(ctx, query.query)
  }
}
