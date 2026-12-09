const amountFormatter = new Intl.NumberFormat('fr-FR', {
  maximumFractionDigits: 2,
})

const compactAmountFormatter = new Intl.NumberFormat('fr-FR', {
  maximumFractionDigits: 1,
})

/**
 * Montant en FCFA avec séparateur de milliers lisible : « 1 300 000 FCFA ».
 * `fr-FR` insère une espace fine insécable (U+202F) que certaines polices
 * rendent comme un vide : on la remplace par une espace insécable classique,
 * qui empêche aussi le nombre de se couper en fin de ligne.
 */
export function formatAmount(value: number): string {
  const digits = amountFormatter
    .format(value)
    .replace(/[\u202f\u00a0]/g, '\u00a0')

  return `${digits} FCFA`
}

/** Montant compact pour les axes : 500k, 1M, 1,5M. */
export function formatCompactAmount(value: number): string {
  const absolute = Math.abs(value)

  if (absolute >= 1_000_000) {
    return `${compactAmountFormatter.format(value / 1_000_000)}M`
  }

  if (absolute >= 1_000) {
    return `${compactAmountFormatter.format(value / 1_000)}k`
  }

  return compactAmountFormatter.format(value)
}

/** Formate une date d'index (AAAA-MM-JJ ou ISO) en JJ/MM/AAAA. */
export function formatDate(value: string | undefined): string {
  if (!value) return '—'
  const [year, month, day] = value.slice(0, 10).split('-')
  if (!year || !month || !day) return value
  return `${day}/${month}/${year}`
}

/** Horodatage local : « 08/12/2026 à 14:05 ». */
export function formatDateTime(value: string | undefined): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value

  const pad = (part: number) => String(part).padStart(2, '0')
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} à ${pad(date.getHours())}:${pad(date.getMinutes())}`
}
