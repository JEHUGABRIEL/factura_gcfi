import { HttpError } from './http.ts'

export type EmailAttachment = {
  filename: string
  /** Contenu du fichier en base64. */
  content: string
}

export type EmailContent = {
  subject: string
  text: string
  html: string
}

export type EmailMessage = EmailContent & {
  to: string[]
  subject: string
  text: string
  html: string
  attachments?: EmailAttachment[]
}

/**
 * L'envoi est facultatif : sans clé Resend ni expéditeur, les fonctions
 * répondent `sent: false` et l'application continue de fonctionner. Un seul
 * expéditeur (`NOTIFY_FROM_EMAIL`) est partagé par les notifications et
 * l'envoi des factures.
 */
export function emailConfigured(): boolean {
  return Boolean(
    Deno.env.get('RESEND_API_KEY')?.trim() &&
      Deno.env.get('NOTIFY_FROM_EMAIL')?.trim(),
  )
}

export async function sendEmail(message: EmailMessage): Promise<void> {
  const apiKey = Deno.env.get('RESEND_API_KEY')?.trim()
  const from = Deno.env.get('NOTIFY_FROM_EMAIL')?.trim()
  if (!apiKey || !from) {
    throw new HttpError(503, 'Envoi d’email non configuré.')
  }

  const replyTo = Deno.env.get('NOTIFY_REPLY_TO')?.trim()
  let response: Response
  try {
    response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: message.to,
        subject: message.subject,
        text: message.text,
        html: message.html,
        ...(replyTo ? { reply_to: replyTo } : {}),
        ...(message.attachments?.length
          ? { attachments: message.attachments }
          : {}),
      }),
    })
  } catch (error) {
    console.error('Resend injoignable :', error)
    throw new HttpError(502, 'Envoi de l’email impossible.')
  }

  if (!response.ok) {
    const detail = await response.text().catch(() => '')
    console.error('Resend a refusé l’email :', response.status, detail)
    throw new HttpError(502, 'Envoi de l’email impossible.')
  }
}
