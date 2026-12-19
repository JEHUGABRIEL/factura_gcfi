import type { Invoice } from '../db/db'
import { clientName } from './document.ts'
import { formatAmount } from './format.ts'

/**
 * Indicatif utilisé quand le numéro saisi est local (RCA). Les numéros
 * complets (avec `+` ou `00`) ne sont pas modifiés.
 */
const DEFAULT_COUNTRY_CODE = '236'

/**
 * Numéro au format attendu par wa.me : chiffres uniquement, indicatif pays
 * inclus, sans `+` ni `00`. Un numéro local de 9 chiffres ou moins reçoit
 * l'indicatif RCA ; les zéros de tête sont retirés.
 */
export function whatsappNumber(phone: string | undefined): string | null {
  if (!phone || !/^[+\d\s().-]+$/.test(phone.trim())) return null

  let digits = phone.replace(/\D/g, '')
  if (digits.startsWith('00')) digits = digits.slice(2)
  if (!digits) return null

  if (digits.length <= 9) {
    digits = `${DEFAULT_COUNTRY_CODE}${digits.replace(/^0+/, '')}`
  }

  return digits.length >= 10 && digits.length <= 15 ? digits : null
}

/** Message d'accompagnement quand aucun PDF n'est stocké dans un bucket. */
export function invoiceWhatsAppMessage(invoice: Invoice): string {
  const document = invoice.documentType === 'proforma' ? 'proforma' : 'facture'
  return [
    `Bonjour ${clientName(invoice)},`,
    '',
    `Veuillez trouver la ${document} ${invoice.number} d’un montant de ${formatAmount(invoice.total)}.`,
    'Merci de votre confiance.',
    '',
    'GCFI Télécom',
  ].join('\n')
}

export function whatsappUrl(
  phone: string | undefined,
  message?: string,
): string | null {
  const number = whatsappNumber(phone)
  if (!number) return null

  return `https://wa.me/${number}${message ? `?text=${encodeURIComponent(message)}` : ''}`
}
