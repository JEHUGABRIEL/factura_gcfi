import type { EmailContent } from '../_shared/email.ts'

export type InvoiceSummary = {
  id: string
  number: string
  clientName: string
  total: number
  requestedAt: string | null
  rejectionReason: string | null
}

export function formatAmount(value: number): string {
  const digits = new Intl.NumberFormat('fr-FR', {
    maximumFractionDigits: 0,
  }).format(value)
  // Espace insécable fine de fr-FR : espace simple pour les clients mail.
  return `${digits.replace(/[\u202f\u00a0]/g, ' ')} FCFA`
}

function formatRequestedAt(value: string | null): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'

  return new Intl.DateTimeFormat('fr-FR', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'Africa/Bangui',
  }).format(date)
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function layout(title: string, body: string): string {
  return `<!doctype html>
<html lang="fr">
  <body style="margin:0;padding:24px;background:#f5f5f5;font-family:Arial,Helvetica,sans-serif;color:#111">
    <div style="max-width:560px;margin:0 auto;padding:24px;background:#fff;border-radius:8px">
      <p style="margin:0 0 4px;font-size:12px;font-weight:bold;letter-spacing:1px;color:#c8102e">FACTURA GCFI-TELECOM</p>
      <h1 style="margin:0 0 16px;font-size:20px">${escapeHtml(title)}</h1>
      ${body}
      <p style="margin:24px 0 0;font-size:12px;color:#666">Email automatique du circuit de validation des factures.</p>
    </div>
  </body>
</html>`
}

function details(rows: [string, string][]): string {
  const cells = rows
    .map(
      ([label, value]) =>
        `<tr><td style="padding:6px 0;color:#666">${escapeHtml(label)}</td><td style="padding:6px 0;text-align:right;font-weight:bold">${escapeHtml(value)}</td></tr>`,
    )
    .join('')

  return `<table style="width:100%;border-collapse:collapse;font-size:14px">${cells}</table>`
}

function button(label: string, href: string): string {
  return `<p style="margin:20px 0 0"><a href="${escapeHtml(href)}" style="display:inline-block;padding:10px 16px;border-radius:4px;background:#c8102e;color:#fff;font-size:14px;font-weight:bold;text-decoration:none">${escapeHtml(label)}</a></p>`
}

/** Email aux administrateurs quand une facture est soumise. */
export function submittedEmail(input: {
  invoice: InvoiceSummary
  requester: string
  appUrl?: string
}): EmailContent {
  const { invoice, requester, appUrl } = input
  const link = appUrl ? `${appUrl}/approvals` : undefined
  const subject = `Facture ${invoice.number} à approuver`

  const rows: [string, string][] = [
    ['Numéro', invoice.number],
    ['Client', invoice.clientName],
    ['Montant', formatAmount(invoice.total)],
    ['Demandée le', formatRequestedAt(invoice.requestedAt)],
    ['Demandée par', requester],
  ]

  const text = [
    'Une facture attend votre approbation.',
    '',
    ...rows.map(([label, value]) => `${label} : ${value}`),
    ...(link ? ['', `Approuver ou rejeter : ${link}`] : []),
  ].join('\n')

  const html = layout(
    'Facture à approuver',
    `<p style="margin:0 0 16px;font-size:14px">Une facture attend votre approbation.</p>${details(rows)}${
      link ? button('Ouvrir les demandes d’approbation', link) : ''
    }`,
  )

  return { subject, text, html }
}

/** Email à la secrétaire quand le PDG a approuvé ou rejeté la facture. */
export function decisionEmail(input: {
  invoice: InvoiceSummary
  event: 'approved' | 'rejected'
  decidedBy: string
  appUrl?: string
}): EmailContent {
  const { invoice, event, decidedBy, appUrl } = input
  const approved = event === 'approved'
  const subject = approved
    ? `Facture ${invoice.number} approuvée`
    : `Facture ${invoice.number} rejetée`
  const intro = approved
    ? `Votre demande d’approbation de la facture ${invoice.number} a été approuvée par ${decidedBy}.`
    : `Votre demande d’approbation de la facture ${invoice.number} a été rejetée par ${decidedBy}.`

  const rows: [string, string][] = [
    ['Numéro', invoice.number],
    ['Client', invoice.clientName],
    ['Montant', formatAmount(invoice.total)],
    ['Demandée le', formatRequestedAt(invoice.requestedAt)],
    ['Décision', approved ? 'Approuvée' : 'Rejetée'],
    ['Décidée par', decidedBy],
  ]
  if (!approved && invoice.rejectionReason) {
    rows.push(['Motif', invoice.rejectionReason])
  }

  const link = appUrl ? `${appUrl}/invoices/${invoice.id}` : undefined
  const text = [
    intro,
    '',
    ...rows.map(([label, value]) => `${label} : ${value}`),
    ...(link ? ['', `Ouvrir la facture : ${link}`] : []),
  ].join('\n')

  const html = layout(
    approved ? 'Facture approuvée' : 'Facture rejetée',
    `<p style="margin:0 0 16px;font-size:14px">${escapeHtml(intro)}</p>${details(rows)}${
      link ? button('Ouvrir la facture', link) : ''
    }`,
  )

  return { subject, text, html }
}
