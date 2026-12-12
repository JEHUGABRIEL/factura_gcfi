import { db } from '../db/db.ts'

/**
 * Référence externe GCFI (ticket 84) : `N°0074/D-GCFI/26`.
 *
 * Le compteur est propre à chaque année civile et repart donc à `0001` en
 * janvier. Il est indépendant du numéro de facture (`N°74/1808/26-GCFI`), qui
 * reste global et suit la date d'émission.
 */
const REFERENCE_PATTERN = /^N°\s*(\d+)\s*\/\s*D-GCFI\s*\/\s*(\d{2})$/i

/** Année sur deux chiffres (`2026` -> `26`). */
function shortYear(year: number): string {
  return String(Math.abs(Math.trunc(year)) % 100).padStart(2, '0')
}

/** `N°0074/D-GCFI/26` pour le compteur 74 et l'année 2026. */
export function buildInvoiceReference(sequence: number, year: number): string {
  return `N°${String(sequence).padStart(4, '0')}/D-GCFI/${shortYear(year)}`
}

/** Relit une référence GCFI ; `null` si elle appartient à une autre série. */
export function parseInvoiceReference(
  value: string,
): { sequence: number; year: number } | null {
  const match = REFERENCE_PATTERN.exec(value.trim())
  if (!match) return null

  return { sequence: Number(match[1]), year: 2000 + Number(match[2]) }
}

/**
 * Compteur à utiliser pour la prochaine référence de l'année : la plus haute
 * valeur déjà attribuée cette année-là, plus un. Les autres références
 * (anciennes séries, saisies libres) sont ignorées.
 */
export function nextReferenceSequence(
  references: (string | undefined)[],
  year: number,
): number {
  const currentYear = shortYear(year)
  const highest = references.reduce((max, value) => {
    if (!value) return max
    const parsed = parseInvoiceReference(value)
    if (!parsed || shortYear(parsed.year) !== currentYear) return max
    return Math.max(max, parsed.sequence)
  }, 0)

  return highest + 1
}

/**
 * Référence suivante de l'année, calculée dans une transaction en lecture :
 * deux enregistrements successifs dans l'onglet ne peuvent pas lire le même
 * compteur. Une référence déjà prise (restauration, autre appareil) est
 * sautée pour rester unique.
 */
export async function generateInvoiceReference(year: number): Promise<string> {
  if (!Number.isFinite(year)) {
    throw new Error(`Année invalide pour la référence : « ${year} ».`)
  }

  return db.transaction('rw', db.invoices, async () => {
    const taken = new Set<string>()
    const references: string[] = []

    await db.invoices.each((invoice) => {
      if (!invoice.reference) return
      references.push(invoice.reference)
      taken.add(invoice.reference.trim().toUpperCase())
    })

    let sequence = nextReferenceSequence(references, year)
    let reference = buildInvoiceReference(sequence, year)

    while (taken.has(reference.toUpperCase())) {
      sequence += 1
      reference = buildInvoiceReference(sequence, year)
    }

    return reference
  })
}
