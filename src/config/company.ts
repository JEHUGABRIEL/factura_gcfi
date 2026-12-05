/**
 * Informations de l'entreprise affichées sur les factures.
 * Valeurs placeholder : à remplacer par les données réelles.
 */
export const company = {
  name: 'FACTURA RCA',
  nif: 'NIF : 0000000000000',
  rccm: 'RCCM : RC/BGF/2026/B/0000',
  address: 'Avenue des Martyrs, Bangui — République Centrafricaine',
  phone: '+236 00 00 00 00',
  email: 'contact@factura-rca.example',
  legalMentions:
    'Facture émise sous réserve d’encaissement. Pénalités de retard : 1 % par mois de retard. Paiement par virement ou mobile money.',
  thanks: 'Merci de votre confiance.',
}

const UNITS = [
  'zéro',
  'un',
  'deux',
  'trois',
  'quatre',
  'cinq',
  'six',
  'sept',
  'huit',
  'neuf',
  'dix',
  'onze',
  'douze',
  'treize',
  'quatorze',
  'quinze',
  'seize',
]

const TENS = [
  '',
  '',
  'vingt',
  'trente',
  'quarante',
  'cinquante',
  'soixante',
  'soixante',
  'quatre-vingt',
  'quatre-vingt',
]

/** 0 à 99. `trailingS` est faux quand le nombre précède mille/million. */
function below100(value: number, trailingS: boolean): string {
  if (value < 17) return UNITS[value]
  if (value === 17) return 'dix-sept'
  if (value === 18) return 'dix-huit'
  if (value === 19) return 'dix-neuf'

  const tens = Math.floor(value / 10)
  const unit = value % 10

  if (tens === 7 || tens === 9) {
    const base = tens === 7 ? 'soixante' : 'quatre-vingt'
    const remainder = value - (tens === 7 ? 60 : 80)
    if (remainder === 11) return `${base} et onze`
    return `${base}-${UNITS[remainder]}`
  }

  const tensWord = TENS[tens]

  if (unit === 0) {
    return tens === 8 && trailingS ? 'quatre-vingts' : tensWord
  }

  if (unit === 1 && tens !== 8) return `${tensWord} et un`

  return `${tensWord}-${UNITS[unit]}`
}

/** 0 à 999. */
function below1000(value: number, trailingS: boolean): string {
  const hundreds = Math.floor(value / 100)
  const remainder = value % 100

  if (hundreds === 0) return below100(remainder, trailingS)

  const centPart =
    hundreds === 1
      ? 'cent'
      : `${UNITS[hundreds]} cent${remainder === 0 && trailingS ? 's' : ''}`

  if (remainder === 0) return centPart

  return `${centPart} ${below100(remainder, trailingS)}`
}

/** Convertit un entier en toutes lettres, en français. */
export function numberToFrenchWords(value: number): string {
  const number = Math.floor(Math.abs(value))
  if (number === 0) return 'zéro'

  const milliards = Math.floor(number / 1_000_000_000)
  const millions = Math.floor((number % 1_000_000_000) / 1_000_000)
  const milliers = Math.floor((number % 1_000_000) / 1000)
  const reste = number % 1000

  const parts: string[] = []

  if (milliards > 0) {
    parts.push(
      `${below1000(milliards, false)} milliard${milliards > 1 ? 's' : ''}`,
    )
  }

  if (millions > 0) {
    parts.push(
      `${below1000(millions, false)} million${millions > 1 ? 's' : ''}`,
    )
  }

  if (milliers > 0) {
    parts.push(milliers === 1 ? 'mille' : `${below1000(milliers, false)} mille`)
  }

  if (reste > 0) {
    parts.push(below1000(reste, true))
  }

  return parts.join(' ')
}
