/**
 * Informations de l'entreprise GCFI affichées sur les documents.
 * Les identifiants (NIF, RCCM) sont stockés sans préfixe : c'est le rendu
 * (PDF, écran) qui ajoute « NIF : » / « RCCM : ».
 */
const ADDRESS =
  "Rue des sœurs, Cité MBEMBE 2, Ombélla M'POKO, BIMBO (RCA) / Hôtel Oubangui PLAZA"

/**
 * Moyens de paiement proposés dans le formulaire (ticket 75). Le numéro ou la
 * mention `details` est prérempli dès que la secrétaire choisit le moyen ;
 * `details` vide laisse la saisie libre.
 */
export type PaymentMethodOption = {
  id: string
  label: string
  details: string
}

export const paymentMethodOptions: PaymentMethodOption[] = [
  { id: 'orange_money', label: 'Par orange money', details: '72727208' },
  {
    id: 'virement_bgfi',
    label: 'Par virement bancaire BGFI',
    details: '37151239101-82',
  },
  {
    id: 'virement_cbca',
    label: 'Par virement bancaire CBCA',
    details: '37325308301-33',
  },
  { id: 'espece', label: 'En espèce', details: '' },
  {
    id: 'cheque',
    label: 'Par chèque',
    details: "À l'ordre de GCFI Telecom",
  },
  { id: 'custom', label: 'Autre (saisie libre)', details: '' },
]

export const company = {
  /** Raison commerciale, en en-tête à côté du logo. */
  name: 'GAVEAUX CHRISTIAN',
  subtitle: 'Firme en Informatique',
  isoMention:
    'Engagée dans la démarche Qualité répondant aux exigences de la norme ISO 9001 : 2015',
  /**
   * Mentions légales complètes du bas de document : forme juridique, activités,
   * adresse. La dernière ligne reprend `address` pour ne pas la dupliquer.
   */
  legalMentions: [
    'Société Gaveaux Christian Firme en Informatique (GCFI) S.A.R.L.U au capital de 1.000.000',
    'Technologies MikroTik - Réseaux Informatiques / Télécoms - Sécurité Informatique - Vente - Formations - Vidéo surveillance - Maintenance réseaux - wifi zone - Installation FAI - WISP',
    ADDRESS,
  ].join('\n'),
  address: ADDRESS,
  phone: '(00236) 72 72 72 08',
  email: 'gcfitelecom@gmail.com',
  nif: 'P369485 D 001',
  rccm: 'CA/BG/2022B493',
  bankName: 'Ecobank',
  bankAccount: '37325308301-33 CBCA',
  bankCode: '33160045351',
  directorName: 'Saint-Christian Adriaque GAVEAUX',
  /** Repli quand une facture n'a pas de moyen de paiement : premier du tableau. */
  defaultPaymentMethod: paymentMethodOptions[0].label,
  /** Libellés seuls, pour les écrans qui n'ont pas besoin du numéro. */
  paymentMethods: paymentMethodOptions.map((option) => option.label),
  defaultPaymentDetails: paymentMethodOptions[0].details,
  paymentTerms: 'À réception de facture',
  latePenalty: '1 % par mois de retard',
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
    // 90 à 99 se lisent sur la base 80 : 91 = quatre-vingt-onze,
    // 98 = quatre-vingt-dix-huit (le reste peut donc valoir 17, 18 ou 19,
    // qu'UNITS ne couvre pas).
    const remainder = value - (tens === 7 ? 60 : 80)
    if (remainder === 11 && tens === 7) return `${base} et onze`
    if (remainder === 17) return `${base}-dix-sept`
    if (remainder === 18) return `${base}-dix-huit`
    if (remainder === 19) return `${base}-dix-neuf`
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
