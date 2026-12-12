import { requireAdmin } from '../_shared/auth.ts'
import { errorResponse, HttpError, json, preflight } from '../_shared/http.ts'
import {
  createServiceClient,
  logSecurityEvent,
  recordSecurityEvent,
  sendSecurityAlert,
} from '../_shared/security.ts'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const FAILED_LOGIN_WINDOW_MS = 5 * 60 * 1000
const FAILED_LOGIN_THRESHOLD = 10

type AlertBody = {
  event?: unknown
  email?: unknown
  invoiceId?: unknown
  number?: unknown
}

/**
 * Point d'entrée des alertes de sécurité.
 *
 * `login_failed` doit rester accessible sans session (l'utilisateur n'est pas
 * encore authentifié) : déployer avec `--no-verify-jwt`. Les autres événements
 * appellent `requireAdmin`, qui vérifie le JWT et le profil avec service_role.
 */
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return preflight()

  try {
    if (req.method !== 'POST') {
      throw new HttpError(405, 'Méthode non autorisée.')
    }

    const body = (await req.json().catch(() => null)) as AlertBody | null
    if (!body || typeof body.event !== 'string') {
      throw new HttpError(400, 'Événement de sécurité requis.')
    }

    if (body.event === 'login_failed') {
      const email =
        typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
      if (email.length > 320 || !EMAIL_PATTERN.test(email)) {
        throw new HttpError(400, 'Adresse email invalide.')
      }

      // Réponse volontairement neutre : l'endpoint ne doit pas révéler si un
      // compte existe ni si l'alerte a été enregistrée.
      try {
        const admin = createServiceClient()
        const since = new Date(
          Date.now() - FAILED_LOGIN_WINDOW_MS,
        ).toISOString()

        const { count, error: countError } = await admin
          .from('security_events')
          .select('id', { count: 'exact', head: true })
          .eq('event_type', 'login_failed')
          .eq('subject', email)
          .gte('created_at', since)

        if (countError) {
          throw new Error(countError.message)
        }

        const attempts = (count ?? 0) + 1
        const forwarded = req.headers
          .get('x-forwarded-for')
          ?.split(',')[0]
          ?.trim()
          .slice(0, 64)
        const userAgent = req.headers.get('user-agent')?.trim().slice(0, 200)
        const event = {
          type: 'login_failed' as const,
          severity: 'warning' as const,
          actorEmail: email,
          subject: email,
          details: {
            attempts,
            window_minutes: FAILED_LOGIN_WINDOW_MS / 60_000,
            source: 'login_form',
            ...(forwarded ? { ip: forwarded } : {}),
            ...(userAgent ? { user_agent: userAgent } : {}),
          },
        }

        logSecurityEvent(event)
        await recordSecurityEvent(admin, event)

        if (attempts > FAILED_LOGIN_THRESHOLD) {
          const { count: alertsSent, error: alertsError } = await admin
            .from('security_events')
            .select('id', { count: 'exact', head: true })
            .eq('event_type', 'login_alert_sent')
            .eq('subject', email)
            .gte('created_at', since)

          if (alertsError) {
            throw new Error(alertsError.message)
          }

          if ((alertsSent ?? 0) === 0) {
            const sent = await sendSecurityAlert(admin, event)
            if (sent) {
              await recordSecurityEvent(admin, {
                type: 'login_alert_sent',
                severity: 'warning',
                actorEmail: email,
                subject: email,
                details: {
                  attempts,
                  window_minutes: FAILED_LOGIN_WINDOW_MS / 60_000,
                },
              })
            }
          }
        }
      } catch (error) {
        console.error(
          'security_alert_login_failed:',
          error instanceof Error ? error.message : error,
        )
      }

      return json({ ok: true }, 202)
    }

    if (body.event === 'invoice_deleted') {
      const { admin, user, profile } = await requireAdmin(req)
      const invoiceId =
        typeof body.invoiceId === 'string' ? body.invoiceId.trim() : ''
      const number =
        typeof body.number === 'string'
          ? body.number.trim().slice(0, 120)
          : 'inconnu'

      if (!invoiceId || invoiceId.length > 120) {
        throw new HttpError(400, 'Identifiant de facture requis.')
      }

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
      } catch (error) {
        console.error(
          'security_alert_invoice_deleted_failed:',
          error instanceof Error ? error.message : error,
        )
      }
      return json({ ok: true })
    }

    throw new HttpError(400, 'Événement de sécurité inconnu.')
  } catch (error) {
    return errorResponse(error)
  }
})
