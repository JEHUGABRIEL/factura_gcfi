import { requireAdmin } from '../_shared/auth.ts'
import { emailConfigured, sendEmail } from '../_shared/email.ts'
import { HttpError, errorResponse, json, preflight } from '../_shared/http.ts'
import { markInvoiceSent } from '../_shared/mark-sent.ts'
import {
  logSecurityEvent,
  recordSecurityEvent,
  sendSecurityAlert,
} from '../_shared/security.ts'
import { readCompanyImages } from '../generate-signed-pdf/assets.ts'
import { renderSignedPdf } from '../generate-signed-pdf/render.ts'
import { invoiceEmail, invoicePdfFilename } from './messages.ts'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

type InvoiceRow = {
  id: string
  number: string
  status: string
  client_type: string | null
  client_snapshot: { name?: unknown } | null
  walkin_client: { name?: unknown } | null
  total: number | null
  due_date: string | null
}

function clientName(row: InvoiceRow): string {
  const walkin = row.walkin_client?.name
  const snapshot = row.client_snapshot?.name
  const name =
    row.client_type === 'walkin' && typeof walkin === 'string' ? walkin : snapshot

  return typeof name === 'string' && name ? name : '—'
}

/**
 * Envoi au client (ticket 73.F). Les administrateurs
 * peuvent expédier une facture approuvée (ou déjà envoyée, pour un renvoi).
 * Le PDF signé est fabriqué côté serveur avec les images du bucket privé,
 * puis joint à l'email ; le client ne fournit que l'identifiant et l'adresse.
 */
export async function handleRequest(req: Request) {
  if (req.method === 'OPTIONS') return preflight()

  try {
    if (req.method !== 'POST') {
      throw new HttpError(405, 'Méthode non autorisée.')
    }

    const { admin, caller, user, profile } = await requireAdmin(req)
    const body = await req.json().catch(() => null)

    if (!body || typeof body.invoiceId !== 'string' || !body.invoiceId.trim()) {
      throw new HttpError(400, 'Identifiant de facture requis.')
    }
    const to = typeof body.to === 'string' ? body.to.trim() : ''
    if (!EMAIL_PATTERN.test(to)) {
      throw new HttpError(400, 'Adresse email du client invalide.')
    }

    const { data, error } = await admin
      .from('invoices')
      .select('*')
      .eq('id', body.invoiceId)
      .is('deleted_at', null)
      .maybeSingle()

    if (error) throw new HttpError(500, 'Lecture de la facture impossible.')
    if (!data) throw new HttpError(404, 'Facture introuvable.')

    const invoice = data as InvoiceRow
    if (invoice.status !== 'approved' && invoice.status !== 'sent') {
      throw new HttpError(
        409,
        'Seule une facture approuvée ou déjà envoyée peut être expédiée.',
      )
    }

    if (!emailConfigured()) {
      return json({ ok: true, sent: false, reason: 'email_not_configured' })
    }

    // Le contrôle de statut précède la lecture des images : une facture non
    // expédiable ne déclenche aucun accès au bucket.
    const images = await readCompanyImages(admin)
    const pdfBase64 = await renderSignedPdf(data, images)

    const event = {
      type: 'signed_pdf_generated' as const,
      severity: 'info' as const,
      actorId: user.id,
      actorEmail: user.email ?? profile.email,
      subject: invoice.number,
      details: { invoiceId: invoice.id, status: invoice.status, channel: 'email' },
    }
    logSecurityEvent(event)
    try {
      await recordSecurityEvent(admin, event)
      await sendSecurityAlert(admin, event)
    } catch (error) {
      console.error(
        'security_alert_signed_pdf_failed:',
        error instanceof Error ? error.message : error,
      )
    }

    const content = invoiceEmail({
      number: invoice.number,
      clientName: clientName(invoice),
      total: typeof invoice.total === 'number' ? invoice.total : 0,
      dueDate: invoice.due_date,
    })

    await sendEmail({
      to: [to],
      ...content,
      attachments: [
        {
          filename: invoicePdfFilename(invoice.number),
          content: pdfBase64,
        },
      ],
    })

    // Le statut est posé côté serveur, pas par le client : `sent` n'est pas
    // accessible en update PostgREST pour un non-admin (ticket 73.G).
    const stamp = await markInvoiceSent(caller, invoice.id, 'email', user.id)

    return json({ ok: true, sent: true, ...stamp })
  } catch (error) {
    return errorResponse(error)
  }
}
