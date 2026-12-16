import { createClient } from 'npm:@supabase/supabase-js@2'
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { emailConfigured, sendEmail } from './email.ts'
import { HttpError } from './http.ts'

export type SecurityEventType =
  | 'login_failed'
  | 'login_alert_sent'
  | 'forbidden_admin_function'
  | 'forbidden_staff_function'
  | 'invoice_deleted'
  | 'signed_pdf_generated'
  | 'user_created'
  | 'user_managed'
  | 'help_requested'

export type SecuritySeverity = 'info' | 'warning' | 'critical'

export type SecurityEvent = {
  type: SecurityEventType
  severity?: SecuritySeverity
  actorId?: string | null
  actorEmail?: string | null
  subject?: string | null
  details?: Record<string, unknown>
}

const EVENT_LABELS: Record<SecurityEventType, string> = {
  login_failed: 'Connexion échouée',
  login_alert_sent: 'Alerte de connexions échouées envoyée',
  forbidden_admin_function: 'Accès administrateur refusé',
  forbidden_staff_function: 'Accès personnel refusé',
  invoice_deleted: 'Facture supprimée',
  signed_pdf_generated: 'PDF signé généré',
  user_created: 'Compte utilisateur créé',
  user_managed: 'Compte utilisateur modifié',
  help_requested: "Question à l'assistant",
}

const SEVERITY_LABELS: Record<SecuritySeverity, string> = {
  info: 'information',
  warning: 'avertissement',
  critical: 'critique',
}

function environmentValue(name: string): string | undefined {
  return Deno.env.get(name)?.trim() || undefined
}

export function createServiceClient(): SupabaseClient {
  const url = environmentValue('SUPABASE_URL')
  const key = environmentValue('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !key) {
    throw new HttpError(500, 'Configuration Supabase incomplète.')
  }
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

/**
 * Trace structurée dans les logs Edge Functions : une seule ligne JSON par
 * événement, sans jeton, mot de passe ni contenu de PDF.
 */
export function logSecurityEvent(
  event: SecurityEvent,
  outcome: 'success' | 'failure' | 'denied' = 'success',
): void {
  console.info(
    JSON.stringify({
      scope: 'security',
      event: event.type,
      outcome,
      severity: event.severity ?? 'warning',
      actor_id: event.actorId ?? null,
      actor_email: event.actorEmail ?? null,
      subject: event.subject ?? null,
      ...event.details,
    }),
  )
}

/** Écrit l'événement dans `security_events` avec la clé service_role. */
export async function recordSecurityEvent(
  admin: SupabaseClient,
  event: SecurityEvent,
): Promise<boolean> {
  const { error } = await admin.from('security_events').insert({
    event_type: event.type,
    severity: event.severity ?? 'warning',
    actor_id: event.actorId ?? null,
    actor_email: event.actorEmail ?? null,
    subject: event.subject ?? null,
    details: event.details ?? {},
  })

  if (error) {
    console.error('security_event_insert_failed:', error.message)
    return false
  }
  return true
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function alertBody(event: SecurityEvent): string {
  const lines = [
    'Une alerte de sécurité a été déclenchée sur Factura GCFI-Telecom.',
    '',
    `Événement : ${EVENT_LABELS[event.type]}`,
    `Gravité : ${SEVERITY_LABELS[event.severity ?? 'warning']}`,
    `Acteur : ${event.actorEmail ?? event.actorId ?? 'inconnu'}`,
    `Sujet : ${event.subject ?? '—'}`,
    `Horodatage : ${new Date().toISOString()}`,
  ]

  const details = Object.entries(event.details ?? {})
  if (details.length > 0) {
    lines.push('', 'Détails :')
    for (const [key, value] of details) {
      lines.push(
        `- ${key} : ${typeof value === 'string' ? value : JSON.stringify(value)}`,
      )
    }
  }

  lines.push(
    '',
    'Consultez Supabase → Logs et la table security_events pour le contexte complet.',
  )
  return lines.join('\n')
}

/**
 * Destinataires des alertes : `SECURITY_ALERT_EMAIL` (liste séparée par des
 * virgules) s'il est défini, sinon les administrateurs et superadmins actifs.
 */
async function securityRecipients(admin: SupabaseClient): Promise<string[]> {
  const configured = environmentValue('SECURITY_ALERT_EMAIL')
  if (configured) {
    return [
      ...new Set(
        configured
          .split(',')
          .map((email) => email.trim())
          .filter((email) => email.includes('@')),
      ),
    ]
  }

  const { data, error } = await admin
    .from('profiles')
    .select('email')
    .in('role', ['admin', 'superadmin'])
    .eq('disabled', false)

  if (error) {
    console.error('security_alert_recipients_failed:', error.message)
    return []
  }

  return [
    ...new Set(
      (data ?? [])
        .map((row) => (typeof row.email === 'string' ? row.email.trim() : ''))
        .filter((email) => email.includes('@')),
    ),
  ]
}

/**
 * Envoie l'alerte si Resend est configuré. Ne lève jamais : une panne email ne
 * doit pas faire échouer l'action métier déjà réalisée.
 */
export async function sendSecurityAlert(
  admin: SupabaseClient,
  event: SecurityEvent,
): Promise<boolean> {
  if (!emailConfigured()) {
    console.info(
      JSON.stringify({
        scope: 'security',
        event: 'alert_skipped',
        reason: 'email_not_configured',
        source_event: event.type,
      }),
    )
    return false
  }

  const recipients = await securityRecipients(admin)
  if (recipients.length === 0) {
    console.info(
      JSON.stringify({
        scope: 'security',
        event: 'alert_skipped',
        reason: 'no_recipient',
        source_event: event.type,
      }),
    )
    return false
  }

  const label = EVENT_LABELS[event.type]
  const text = alertBody(event)
  try {
    await sendEmail({
      to: recipients,
      subject: `[Factura] Alerte sécurité — ${label}`,
      text,
      html: `<pre style="font-family: system-ui, sans-serif; white-space: pre-wrap">${escapeHtml(text)}</pre>`,
    })
    return true
  } catch (error) {
    console.error(
      'security_alert_email_failed:',
      error instanceof Error ? error.message : error,
    )
    return false
  }
}
