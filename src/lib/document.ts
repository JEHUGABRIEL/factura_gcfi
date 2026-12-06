import type { Client, ClientType, Invoice, WalkinClient } from '../db/db'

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

/** Champs saisis pour un client de circonstance. */
export type WalkinFields = { name: string; phone: string; nif: string }

/**
 * Identité imprimée sur le document, selon le type de client.
 * Un client de circonstance n'a pas de fiche : son snapshot est construit à
 * partir des champs saisis et `clientId` reste vide (sinon la facture
 * pointerait vers un client inexistant après synchronisation).
 */
export function buildClientIdentity(input: {
  clientType: ClientType
  walkin: WalkinFields
  registered?: Client
  createdAt: string
}): { clientId?: string; clientSnapshot: Client; walkinClient?: WalkinClient } {
  if (input.clientType === 'walkin') {
    const walkin: WalkinClient = {
      name: input.walkin.name.trim(),
      phone: input.walkin.phone.trim() || undefined,
      nif: input.walkin.nif.trim() || undefined,
    }

    return {
      clientId: undefined,
      walkinClient: walkin,
      clientSnapshot: {
        name: walkin.name,
        phone: walkin.phone,
        nif: walkin.nif,
        createdAt: input.createdAt,
        syncStatus: 'pending',
      },
    }
  }

  const registered = input.registered as Client
  return {
    clientId: registered.id,
    clientSnapshot: { ...registered },
  }
}

/** Date au format JJ/MM/AA des modèles GCFI (2026-08-18 → 18/08/26). */
export function formatShortDate(value: string | undefined): string {
  if (!value) return '—'
  const [year, month, day] = value.slice(0, 10).split('-')
  if (!year || !month || !day) return value
  return `${day}/${month}/${year.slice(2)}`
}

/**
 * Nom du fichier PDF téléchargé. Le numéro GCFI contient des barres obliques
 * (`N°74/1808/26-GCFI`) interdites dans un nom de fichier : sans ce
 * remplacement, le navigateur les transforme en « _ ».
 */
export function pdfFileName(number: string): string {
  return `${number.replace(/\//g, '-')}.pdf`
}

/** Titre de l'encadré : « FACTURE » ou « PROFORMA ». */
export function documentLabel(invoice: Invoice): 'FACTURE' | 'PROFORMA' {
  return invoice.documentType === 'proforma' ? 'PROFORMA' : 'FACTURE'
}

export type TaxSummary = {
  /** Montant hors taxes : sous-total moins remise. */
  taxable: number
  vatRate: number
  vatAmount: number
  /** Montant dû : HT + TVA. */
  total: number
  /** Le document doit afficher les lignes de TVA et le total TTC. */
  showsVat: boolean
}

/**
 * Le template GCFI est 100 % HT par défaut. Dès qu'un taux ou un montant de
 * TVA existe, le PDF doit faire apparaître la TVA : sinon un document taxé
 * serait présenté comme hors taxes.
 */
export function taxSummary(invoice: Invoice): TaxSummary {
  const vatRate = invoice.vatRate ?? 0
  const vatAmount = invoice.vatAmount ?? 0

  return {
    taxable: invoice.subtotal - invoice.discount,
    vatRate,
    vatAmount,
    total: invoice.total,
    showsVat: vatRate > 0 || vatAmount > 0,
  }
}
