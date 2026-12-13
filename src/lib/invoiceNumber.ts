/**
 * Numérotation GCFI — logique pure, sans IndexedDB (donc testable telle quelle).
 *
 * Format : `N°<compteur>/<JJMM>/<AA>-GCFI`, par exemple `N°74/1808/26-GCFI`
 * pour une facture du 18/08/2026. Le compteur est global : il ne dépend ni du
 * type de document (proforma ou facture définitive) ni de l'année.
 */

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})/
const NUMBER_SEQUENCE = /^N°(\d+)\//

/** Référence commerciale issue du même compteur que le numéro GCFI. */
export function referenceFromInvoiceNumber(number: string): string {
  const match = /^(N°\d+)\/\d{4}\/(\d{2})-GCFI$/.exec(number)
  if (!match) throw new Error('Numéro GCFI invalide pour la référence.')
  return `${match[1]}/D-GCFI/${match[2]}`
}

/** `N°74/1808/26-GCFI` pour le compteur 74 et la date 2026-08-18. */
export function buildInvoiceNumber(sequence: number, date: string): string {
  const match = ISO_DATE.exec(date)
  if (!match) {
    throw new Error(`Date invalide pour la numérotation : « ${date} ».`)
  }

  const [, year, month, day] = match
  return `N°${sequence}/${day}${month}/${year.slice(2)}-GCFI`
}

/**
 * Compteur à utiliser pour le prochain document : le plus grand numéro GCFI
 * déjà attribué, plus un. Les anciens numéros (`FAC-AAAA-XXXX`) sont ignorés :
 * ils n'appartiennent pas à la série GCFI.
 */
export function nextSequenceFrom(numbers: string[]): number {
  const highest = numbers.reduce((max, number) => {
    const match = NUMBER_SEQUENCE.exec(number)
    return match ? Math.max(max, Number(match[1])) : max
  }, 0)

  return highest + 1
}
