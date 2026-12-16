import { requireAdmin } from '../_shared/auth.ts'
import { errorResponse, HttpError, json, preflight } from '../_shared/http.ts'
import { logSecurityEvent, recordSecurityEvent, sendSecurityAlert } from '../_shared/security.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return preflight()

  try {
    if (req.method !== 'POST') throw new HttpError(405, 'Méthode non autorisée.')
    const { admin, user, profile } = await requireAdmin(req)
    const body = await req.json().catch(() => null)
    if (body?.event !== 'invoice_deleted') throw new HttpError(400, 'Événement de sécurité inconnu.')

    const invoiceId = typeof body.invoiceId === 'string' ? body.invoiceId.trim() : ''
    const number = typeof body.number === 'string' ? body.number.trim().slice(0, 120) : 'inconnu'
    if (!invoiceId || invoiceId.length > 120) throw new HttpError(400, 'Identifiant de facture requis.')

    const event = {
      type: 'invoice_deleted' as const,
      severity: 'warning' as const,
      actorId: user.id,
      actorEmail: user.email ?? profile.email,
      subject: number,
      details: { invoiceId },
    }

    logSecurityEvent(event)
    try {
      await recordSecurityEvent(admin, event)
      await sendSecurityAlert(admin, event)
    } catch {
      console.error('security_alert_invoice_deleted_failed')
    }
    return json({ ok: true })
  } catch (error) {
    return errorResponse(error)
  }
})
