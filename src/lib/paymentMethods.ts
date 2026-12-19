import { paymentMethodOptions } from '../config/company.ts'
import type { PaymentMethodOption } from '../config/company.ts'

/**
 * Les factures déjà en base stockent un libellé libre (`paymentMethod`) et un
 * numéro (`paymentDetails`). Ces helpers font le pont avec les options
 * structurées du formulaire (ticket 75) sans migrer les données.
 */
export const CUSTOM_PAYMENT_METHOD_ID = 'custom'

export function paymentMethodOption(id: string): PaymentMethodOption | undefined {
  return paymentMethodOptions.find((option) => option.id === id)
}

/**
 * Retrouve l'option correspondant à un libellé enregistré. Un libellé inconnu
 * (ancienne facture, saisie libre) retombe sur « Autre (saisie libre) ».
 */
export function paymentMethodOptionId(label: string | undefined): string {
  const needle = (label ?? '').trim()
  if (!needle) return CUSTOM_PAYMENT_METHOD_ID

  const found = paymentMethodOptions.find((option) => option.label === needle)
  return found ? found.id : CUSTOM_PAYMENT_METHOD_ID
}

/**
 * Le numéro n'est verrouillé que s'il est prérempli par l'option : « En espèce »
 * ou « Autre » laissent la saisie libre.
 */
export function isPaymentDetailsLocked(id: string): boolean {
  if (id === CUSTOM_PAYMENT_METHOD_ID) return false
  const option = paymentMethodOption(id)
  return Boolean(option && option.details)
}

export function paymentFieldsForOption(id: string, currentLabel: string) {
  const option = paymentMethodOption(id)
  return {
    label: id === CUSTOM_PAYMENT_METHOD_ID ? currentLabel : option?.label ?? currentLabel,
    details: option?.details ?? '',
    locked: isPaymentDetailsLocked(id),
  }
}
