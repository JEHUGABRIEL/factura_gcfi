const amountFormatter = new Intl.NumberFormat('fr-FR', {
  maximumFractionDigits: 2,
})

export function formatAmount(value: number): string {
  return `${amountFormatter.format(value)} FCFA`
}

/** Formate une date d'index (AAAA-MM-JJ ou ISO) en JJ/MM/AAAA. */
export function formatDate(value: string | undefined): string {
  if (!value) return '—'
  const [year, month, day] = value.slice(0, 10).split('-')
  if (!year || !month || !day) return value
  return `${day}/${month}/${year}`
}
