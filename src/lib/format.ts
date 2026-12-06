const amountFormatter = new Intl.NumberFormat('fr-FR', {
  maximumFractionDigits: 2,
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

/** Formate une date d'index (AAAA-MM-JJ ou ISO) en JJ/MM/AAAA. */
export function formatDate(value: string | undefined): string {
  if (!value) return '—'
  const [year, month, day] = value.slice(0, 10).split('-')
  if (!year || !month || !day) return value
  return `${day}/${month}/${year}`
}
