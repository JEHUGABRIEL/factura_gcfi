import { test } from 'node:test'
import assert from 'node:assert/strict'
import { paymentMethodOptions } from '../config/company.ts'
import {
  CUSTOM_PAYMENT_METHOD_ID,
  isPaymentDetailsLocked,
  paymentMethodOption,
  paymentMethodOptionId,
} from './paymentMethods.ts'

test('chaque libellé connu retrouve son option', () => {
  for (const option of paymentMethodOptions) {
    assert.equal(paymentMethodOptionId(option.label), option.id, option.label)
  }
})

test('un libellé inconnu ou vide retombe sur la saisie libre', () => {
  assert.equal(paymentMethodOptionId('Par mobile money'), CUSTOM_PAYMENT_METHOD_ID)
  assert.equal(paymentMethodOptionId('En espèces'), CUSTOM_PAYMENT_METHOD_ID)
  assert.equal(paymentMethodOptionId(''), CUSTOM_PAYMENT_METHOD_ID)
  assert.equal(paymentMethodOptionId(undefined), CUSTOM_PAYMENT_METHOD_ID)
  assert.equal(paymentMethodOptionId('  '), CUSTOM_PAYMENT_METHOD_ID)
})

test('le numéro est verrouillé seulement quand l’option le préremplit', () => {
  assert.equal(isPaymentDetailsLocked('orange_money'), true)
  assert.equal(isPaymentDetailsLocked('virement_bgfi'), true)
  assert.equal(isPaymentDetailsLocked('virement_cbca'), true)
  assert.equal(isPaymentDetailsLocked('cheque'), true)
  assert.equal(isPaymentDetailsLocked('espece'), false)
  assert.equal(isPaymentDetailsLocked(CUSTOM_PAYMENT_METHOD_ID), false)
  assert.equal(isPaymentDetailsLocked('inconnu'), false)
})

test('les numéros attendus sont ceux du ticket 75', () => {
  assert.equal(paymentMethodOption('orange_money')?.details, '72727208')
  assert.equal(paymentMethodOption('virement_bgfi')?.details, '37151239101-82')
  assert.equal(paymentMethodOption('virement_cbca')?.details, '37325308301-33')
  assert.equal(paymentMethodOption('espece')?.details, '')
  assert.equal(paymentMethodOption('cheque')?.details, "À l'ordre de GCFI Telecom")
  assert.equal(paymentMethodOption('custom')?.details, '')
})

test('le repli de l’entreprise suit la première option', () => {
  assert.equal(paymentMethodOptions[0].id, 'orange_money')
  assert.equal(paymentMethodOptions[0].label, 'Par orange money')
  assert.equal(paymentMethodOptions[0].details, '72727208')
})
