import { company } from '../_shared/company.ts'
import type { EmailContent } from '../_shared/email.ts'

function formatAmount(value: number): string {
  const digits = new Intl.NumberFormat('fr-FR', {
    maximumFractionDigits: 0,
  }).format(value)
  return `${digits.replace(/[\u202f\u00a0]/g, ' ')} FCFA`
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** Nom de fichier sûr : le numéro GCFI contient des barres obliques. */
export function invoicePdfFilename(number: string): string {
  const safe = number
    .replace(/[^0-9A-Za-z]+/g, '-')
    .replace(/^-+|-+$/g, '')

  return `facture-${safe || 'gcfi'}.pdf`
}

export function invoiceEmail(input: {
  number: string
  clientName: string
  total: number
  dueDate?: string | null
}): EmailContent {
  const { number, clientName, total, dueDate } = input
  const due = dueDate ? dueDate.slice(0, 10).split('-').reverse().join('/') : ''
  const subject = `Facture ${number} — ${company.name}`
  const greeting = `Bonjour ${clientName},`
  const amount = formatAmount(total)
  const deadline = due ? `, à régler avant le ${due}` : ''

  const text = [
    greeting,
    '',
    `Veuillez trouver ci-joint la facture ${number} d’un montant de ${amount}${deadline}.`,
    '',
    'Merci de votre confiance.',
    `${company.name} — ${company.subtitle}`,
    `${company.phone} · ${company.email}`,
  ].join('\n')

  const html = `<!doctype html>
<html lang="fr">
  <body style="margin:0;padding:24px;background:#f5f5f5;font-family:Arial,Helvetica,sans-serif;color:#111">
    <div style="max-width:560px;margin:0 auto;padding:24px;background:#fff;border-radius:8px">
      <p style="margin:0 0 4px;font-size:12px;font-weight:bold;letter-spacing:1px;color:#c8102e">FACTURA GCFI-TELECOM</p>
      <h1 style="margin:0 0 16px;font-size:20px">Facture ${escapeHtml(number)}</h1>
      <p style="margin:0 0 12px;font-size:14px">${escapeHtml(greeting)}</p>
      <p style="margin:0 0 12px;font-size:14px">Veuillez trouver ci-joint la facture <strong>${escapeHtml(number)}</strong> d’un montant de <strong>${escapeHtml(amount)}</strong>${escapeHtml(deadline)}.</p>
      <p style="margin:0 0 12px;font-size:14px">Merci de votre confiance.</p>
      <p style="margin:20px 0 0;font-size:13px;color:#444">${escapeHtml(company.name)} — ${escapeHtml(company.subtitle)}<br>${escapeHtml(company.phone)} · ${escapeHtml(company.email)}</p>
    </div>
  </body>
</html>`

  return { subject, text, html }
}
