import { requireActiveStaff, requireAdmin } from '../_shared/auth.ts'
import type { StaffContext } from '../_shared/auth.ts'
import { HttpError, errorResponse, json, preflight } from '../_shared/http.ts'
import { emailConfigured, sendEmail } from '../_shared/email.ts'
import { decisionEmail, submittedEmail } from './messages.ts'
import type { InvoiceSummary } from './messages.ts'

export type ApprovalEvent = 'submitted' | 'approved' | 'rejected'

const EVENTS: readonly ApprovalEvent[] = ['submitted', 'approved', 'rejected']

/**
 * L'écriture locale du statut peut précéder son push : on accepte donc le
 * statut avant et après la transition. Le contenu de l'email, lui, vient
 * toujours de la ligne serveur, jamais du corps de la requête.
 */
const ALLOWED_STATUSES: Record<ApprovalEvent, readonly string[]> = {
  submitted: ['draft', 'pending_approval'],
  approved: ['pending_approval', 'approved'],
  rejected: ['pending_approval', 'rejected'],
}

type InvoiceRow = {
  id: string
  number: string
  status: string
  client_snapshot: unknown
  total: number | null
  approval_requested_at: string | null
  approval_requested_by: string | null
  rejection_reason: string | null
}

function isApprovalEvent(value: unknown): value is ApprovalEvent {
  return (
    typeof value === 'string' && (EVENTS as readonly string[]).includes(value)
  )
}

function summarize(row: InvoiceRow): InvoiceSummary {
  const snapshot = row.client_snapshot
  const name =
    typeof snapshot === 'object' && snapshot !== null
      ? (snapshot as { name?: unknown }).name
      : undefined

  return {
    id: row.id,
    number: row.number,
    clientName: typeof name === 'string' && name ? name : '—',
    total: typeof row.total === 'number' ? row.total : 0,
    requestedAt: row.approval_requested_at,
    rejectionReason: row.rejection_reason,
  }
}

function requesterLabel(context: StaffContext): string {
  return (
    context.profile.full_name?.trim() ||
    context.user.email ||
    context.profile.email ||
    'un utilisateur'
  )
}

function isEmail(value: unknown): value is string {
  return typeof value === 'string' && value.includes('@')
}

/** Administrateurs et superadmins actifs, destinataires d'une soumission. */
async function adminRecipients(context: StaffContext): Promise<string[]> {
  const { data, error } = await context.admin
    .from('profiles')
    .select('email')
    .in('role', ['admin', 'superadmin'])
    .eq('disabled', false)

  if (error) {
    throw new HttpError(500, 'Lecture des administrateurs impossible.')
  }

  const emails = (data ?? [])
    .map((row) => row.email)
    .filter((email): email is string => isEmail(email))

  return [...new Set(emails)]
}

/** Auteur de la demande, destinataire de la décision. */
async function requesterRecipient(
  context: StaffContext,
  invoice: InvoiceRow,
): Promise<string[]> {
  if (!invoice.approval_requested_by) return []

  const { data, error } = await context.admin
    .from('profiles')
    .select('email, disabled')
    .eq('id', invoice.approval_requested_by)
    .maybeSingle()

  if (error) {
    throw new HttpError(500, 'Lecture du demandeur impossible.')
  }
  if (!data || data.disabled === true || !isEmail(data.email)) return []

  return [data.email]
}

export async function handleRequest(req: Request) {
  if (req.method === 'OPTIONS') return preflight()

  try {
    if (req.method !== 'POST') {
      throw new HttpError(405, 'Méthode non autorisée.')
    }

    const body = await req.json().catch(() => null)
    if (!body || typeof body.invoiceId !== 'string' || !body.invoiceId.trim()) {
      throw new HttpError(400, 'Identifiant de facture requis.')
    }
    if (!isApprovalEvent(body.event)) {
      throw new HttpError(400, 'Événement d’approbation inconnu.')
    }

    const event = body.event
    const context =
      event === 'submitted'
        ? await requireActiveStaff(req)
        : await requireAdmin(req)

    const { data, error } = await context.admin
      .from('invoices')
      .select(
        'id, number, status, client_snapshot, total, approval_requested_at, approval_requested_by, rejection_reason',
      )
      .eq('id', body.invoiceId)
      .is('deleted_at', null)
      .maybeSingle()

    if (error) throw new HttpError(500, 'Lecture de la facture impossible.')
    if (!data) throw new HttpError(404, 'Facture introuvable.')

    const invoice = data as InvoiceRow
    if (!ALLOWED_STATUSES[event].includes(invoice.status)) {
      throw new HttpError(409, 'Statut incompatible avec la notification.')
    }

    if (!emailConfigured()) {
      return json({ ok: true, sent: false, reason: 'email_not_configured' })
    }

    const recipients =
      event === 'submitted'
        ? await adminRecipients(context)
        : await requesterRecipient(context, invoice)

    if (recipients.length === 0) {
      return json({ ok: true, sent: false, reason: 'no_recipient' })
    }

    const summary = summarize(invoice)
    const appUrl = Deno.env.get('APP_URL')?.trim().replace(/\/+$/, '')
    const content =
      event === 'submitted'
        ? submittedEmail({
            invoice: summary,
            requester: requesterLabel(context),
            appUrl,
          })
        : decisionEmail({
            invoice: summary,
            event,
            decidedBy: requesterLabel(context),
            appUrl,
          })

    await sendEmail({ to: recipients, ...content })

    return json({ ok: true, sent: true, recipients: recipients.length })
  } catch (error) {
    return errorResponse(error)
  }
}
