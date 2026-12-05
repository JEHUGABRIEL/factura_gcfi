/** Arrondi comptable à 2 décimales (les montants FCFA sont entiers en pratique). */
export function round2(value: number): number {
  return Math.round(value * 100) / 100
}

/** Convertit une saisie (chaîne, virgule acceptée) en nombre sûr. */
export function toNumber(value: string | number): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0
  const parsed = Number(value.replace(',', '.'))
  return Number.isFinite(parsed) ? parsed : 0
}

export type PricedLine = {
  quantity: number
  unitPrice: number
  total: number
}

export type LineInput = {
  quantity: string | number
  unitPrice: string | number
}

export type InvoiceTotals<T extends LineInput> = {
  computedLines: (T & PricedLine)[]
  subtotal: number
  discount: number
  vatRate: number
  vatAmount: number
  total: number
}

/**
 * Règles de calcul d'une facture, partagées par le formulaire et le PDF :
 * remise bornée au sous-total, TVA appliquée **après** remise.
 */
export function computeTotals<T extends LineInput>(
  lines: readonly T[],
  discountInput: string | number,
  vatRateInput: string | number,
): InvoiceTotals<T> {
  const computedLines = lines.map((line) => {
    const quantity = toNumber(line.quantity)
    const unitPrice = toNumber(line.unitPrice)
    return {
      ...line,
      quantity,
      unitPrice,
      total: round2(quantity * unitPrice),
    }
  })

  const subtotal = round2(
    computedLines.reduce((sum, line) => sum + line.total, 0),
  )
  const discount = Math.min(Math.max(toNumber(discountInput), 0), subtotal)
  const taxable = round2(subtotal - discount)
  const vatRate = Math.max(toNumber(vatRateInput), 0)
  const vatAmount = round2((taxable * vatRate) / 100)

  return {
    computedLines,
    subtotal,
    discount,
    vatRate,
    vatAmount,
    total: round2(taxable + vatAmount),
  }
}
