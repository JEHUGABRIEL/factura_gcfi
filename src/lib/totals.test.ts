import { test } from 'node:test'
import assert from 'node:assert/strict'
import { computeTotals, round2, toNumber } from './totals.ts'

const recetteLines = [
  { quantity: '2', unitPrice: '25000' },
  { quantity: '1', unitPrice: '15000' },
  { quantity: '3', unitPrice: '7500' },
]

test('facture de la recette : 87 500 − 5 000, TVA 19 % = 98 175', () => {
  const totals = computeTotals(recetteLines, '5000', '19')

  assert.deepEqual(
    totals.computedLines.map((line) => line.total),
    [50000, 15000, 22500],
  )
  assert.equal(totals.subtotal, 87500)
  assert.equal(totals.discount, 5000)
  assert.equal(totals.vatRate, 19)
  assert.equal(totals.vatAmount, 15675)
  assert.equal(totals.total, 98175)
})

test('la TVA est calculée après la remise', () => {
  const sansRemise = computeTotals(recetteLines, '0', '19')
  const avecRemise = computeTotals(recetteLines, '5000', '19')

  assert.equal(sansRemise.vatAmount, round2(87500 * 0.19))
  assert.equal(avecRemise.vatAmount, round2(82500 * 0.19))
  assert.equal(avecRemise.vatAmount, 15675)
})

test('la remise est bornée entre 0 et le sous-total', () => {
  const tropGrande = computeTotals(recetteLines, '200000', '19')
  assert.equal(tropGrande.discount, 87500)
  assert.equal(tropGrande.vatAmount, 0)
  assert.equal(tropGrande.total, 0)

  const negative = computeTotals(recetteLines, '-100', '19')
  assert.equal(negative.discount, 0)
  assert.equal(negative.total, 104125)
})

test('TVA à 0 % ou vide', () => {
  assert.equal(computeTotals(recetteLines, '5000', '0').total, 82500)
  assert.equal(computeTotals(recetteLines, '5000', '').vatAmount, 0)
  assert.equal(computeTotals(recetteLines, '5000', '-5').vatRate, 0)
})

test('saisies invalides ou vides traitées comme zéro', () => {
  const totals = computeTotals(
    [
      { quantity: 'abc', unitPrice: '25000' },
      { quantity: '', unitPrice: '' },
      { quantity: '2', unitPrice: '7,5' },
    ],
    'inconnue',
    'inconnue',
  )

  assert.deepEqual(
    totals.computedLines.map((line) => line.total),
    [0, 0, 15],
  )
  assert.equal(totals.subtotal, 15)
  assert.equal(totals.discount, 0)
  assert.equal(totals.total, 15)
  assert.ok(Number.isFinite(totals.total))
})

test('arrondi à 2 décimales', () => {
  assert.equal(round2(0.005), 0.01)
  assert.equal(round2(1.234), 1.23)
  assert.equal(round2(1.235), 1.24)
  assert.equal(round2(3333.333), 3333.33)
  assert.equal(toNumber('12,5'), 12.5)
})

test('les champs de la ligne sont conservés pour l’enregistrement', () => {
  const totals = computeTotals(
    [
      {
        key: 'ligne-1',
        productId: 'produit-1',
        description: 'Prestation conseil',
        quantity: '2',
        unitPrice: '25000',
      },
    ],
    '',
    '19',
  )

  const [line] = totals.computedLines
  assert.equal(line.key, 'ligne-1')
  assert.equal(line.productId, 'produit-1')
  assert.equal(line.description, 'Prestation conseil')
  assert.equal(line.quantity, 2)
  assert.equal(line.unitPrice, 25000)
  assert.equal(line.total, 50000)
})
