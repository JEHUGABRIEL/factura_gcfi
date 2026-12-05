import { test } from 'node:test'
import assert from 'node:assert/strict'
import { numberToFrenchWords } from './company.ts'

test('unités, dizaines et accords', () => {
  assert.equal(numberToFrenchWords(0), 'zéro')
  assert.equal(numberToFrenchWords(1), 'un')
  assert.equal(numberToFrenchWords(16), 'seize')
  assert.equal(numberToFrenchWords(17), 'dix-sept')
  assert.equal(numberToFrenchWords(20), 'vingt')
  assert.equal(numberToFrenchWords(21), 'vingt et un')
  assert.equal(numberToFrenchWords(70), 'soixante-dix')
  assert.equal(numberToFrenchWords(71), 'soixante et onze')
  assert.equal(numberToFrenchWords(80), 'quatre-vingts')
  assert.equal(numberToFrenchWords(81), 'quatre-vingt-un')
})

test('90 à 99 : construits sur la base 80 (régression « quatre-vingt-undefined »)', () => {
  assert.equal(numberToFrenchWords(90), 'quatre-vingt-dix')
  assert.equal(numberToFrenchWords(91), 'quatre-vingt-onze')
  assert.equal(numberToFrenchWords(92), 'quatre-vingt-douze')
  assert.equal(numberToFrenchWords(95), 'quatre-vingt-quinze')
  assert.equal(numberToFrenchWords(97), 'quatre-vingt-dix-sept')
  assert.equal(numberToFrenchWords(98), 'quatre-vingt-dix-huit')
  assert.equal(numberToFrenchWords(99), 'quatre-vingt-dix-neuf')

  for (let value = 90; value <= 99; value += 1) {
    assert.doesNotMatch(numberToFrenchWords(value), /undefined/)
  }
})

test('centaines, milliers, millions', () => {
  assert.equal(numberToFrenchWords(100), 'cent')
  assert.equal(numberToFrenchWords(101), 'cent un')
  assert.equal(numberToFrenchWords(175), 'cent soixante-quinze')
  assert.equal(numberToFrenchWords(200), 'deux cents')
  assert.equal(numberToFrenchWords(1000), 'mille')
  assert.equal(numberToFrenchWords(2000), 'deux mille')
  assert.equal(numberToFrenchWords(80000), 'quatre-vingt mille')
  assert.equal(numberToFrenchWords(1000000), 'un million')
  assert.equal(numberToFrenchWords(2000001), 'deux millions un')
})

test('montants de la recette (ticket 20)', () => {
  assert.equal(
    numberToFrenchWords(98175),
    'quatre-vingt-dix-huit mille cent soixante-quinze',
  )
  assert.equal(
    numberToFrenchWords(127925),
    'cent vingt-sept mille neuf cent vingt-cinq',
  )
})
