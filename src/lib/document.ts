import type { Invoice } from '../db/db'

/**
 * Règles d'affichage des documents GCFI — logique pure, sans IndexedDB ni
 * react-pdf, donc testable directement.
 */

/**
 * Nom à imprimer sur la ligne « Client: ».
 * Un client de circonstance (passage) n'a pas de fiche : c'est le nom saisi
 * dans `walkinClient` qui fait foi, et non le snapshot.
 */
export function clientName(invoice: Invoice): string {
  if (invoice.clientType === 'walkin' && invoice.walkinClient?.name) {
    return invoice.walkinClient.name
  }
  return invoice.clientSnapshot.name
}

/** Date au format JJ/MM/AA des modèles GCFI (2026-08-18 → 18/08/26). */
export function formatShortDate(value: string | undefined): string {
  if (!value) return '—'
  const [year, month, day] = value.slice(0, 10).split('-')
  if (!year || !month || !day) return value
  return `${day}/${month}/${year.slice(2)}`
}

/** Titre de l'encadré : « FACTURE » ou « PROFORMA ». */
export function documentLabel(invoice: Invoice): 'FACTURE' | 'PROFORMA' {
  return invoice.documentType === 'proforma' ? 'PROFORMA' : 'FACTURE'
}
