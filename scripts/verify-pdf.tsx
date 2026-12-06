/**
 * Facture de contrôle pour `npm run verify:pdf` (ticket 36).
 *
 * Elle ne sert qu'à la vérification : elle exerce tous les blocs du PDF (en-tête
 * société, client complet, conditions de paiement, remise, TVA, notes, montant
 * en toutes lettres, pied de page légal). Les valeurs attendues sont déduites de
 * `src/config/company.ts`, donc injecter les vraies données suffit : rien à
 * mettre à jour ici.
 */
import { renderToBuffer } from '@react-pdf/renderer'
import { company, numberToFrenchWords } from '../src/config/company'
import type { Invoice } from '../src/db/db'
import { formatDate } from '../src/lib/format'
import { statusLabel } from '../src/lib/invoiceStatus'
import InvoicePDF from '../src/pdf/InvoicePDF'

/**
 * Copie du formateur de `src/pdf/InvoicePDF.tsx` : le script ne peut pas
 * l'importer sans rendre le PDF dépendant du banc. Si le format change d'un
 * côté, la vérification échoue — c'est le signal attendu.
 */
const THOUSANDS_SEPARATOR = ' '

function money(value: number): string {
  const rounded = Math.round(value)
  const grouped = Math.abs(rounded)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, THOUSANDS_SEPARATOR)
  return `${rounded < 0 ? '-' : ''}${grouped}${THOUSANDS_SEPARATOR}FCFA`
}

const lines = [
  { description: 'Prestation de conseil', quantity: 2, unitPrice: 25000, total: 50000 },
  { description: 'Hébergement mensuel', quantity: 1, unitPrice: 15000, total: 15000 },
  { description: 'Formation utilisateurs', quantity: 3, unitPrice: 7500, total: 22500 },
]

const subtotal = lines.reduce((sum, line) => sum + line.total, 0)
const discount = 5000
const vatRate = 19
const vatAmount = Math.round((subtotal - discount) * vatRate) / 100
const total = subtotal - discount + vatAmount

export const controlInvoice: Invoice = {
  id: 'control-0000-4000-8000-000000000001',
  number: 'N°900/0612/26-GCFI',
  documentType: 'invoice',
  clientType: 'registered',
  clientId: 'control-client',
  clientSnapshot: {
    id: 'control-client',
    name: 'Société Contrôle SARL',
    address: 'Rue des Palmiers, quartier Sica, Bangui',
    phone: '+236 75 44 33 22',
    email: 'compta@controle.example',
    nif: 'NIF CLIENT 777',
    createdAt: '2026-11-01T08:00:00.000Z',
    syncStatus: 'synced',
  },
  date: '2026-12-06',
  dueDate: '2026-12-31',
  lines,
  subtotal,
  discount,
  vatRate,
  vatAmount,
  total,
  status: 'sent',
  notes: 'Paiement attendu avant la date d’échéance.',
  createdAt: '2026-12-06T09:00:00.000Z',
  updatedAt: '2026-12-06T09:00:00.000Z',
  syncStatus: 'synced',
}

export async function renderControlPdf(): Promise<Uint8Array> {
  return renderToBuffer(<InvoicePDF invoice={controlInvoice} />)
}

export type ExpectedField = { section: string; label: string; value: string }

/** Chaque fragment doit apparaître dans le texte extrait du PDF. */
export function expectedFields(): ExpectedField[] {
  const client = controlInvoice.clientSnapshot
  const vatLabel = `TVA (${String(Number(vatRate.toFixed(2))).replace('.', ',')} %)`

  return [
    { section: 'En-tête', label: 'Nom de l’entreprise', value: company.name },
    { section: 'En-tête', label: 'Sous-titre', value: company.subtitle },
    { section: 'En-tête', label: 'Mention ISO', value: company.isoMention },
    { section: 'En-tête', label: 'Adresse', value: company.address },
    { section: 'En-tête', label: 'Téléphone', value: company.phone },
    { section: 'En-tête', label: 'Email', value: company.email },
    { section: 'En-tête', label: 'NIF', value: `NIF : ${company.nif}` },
    { section: 'En-tête', label: 'RCCM', value: `RCCM : ${company.rccm}` },

    { section: 'Facture', label: 'Titre', value: 'FACTURE' },
    { section: 'Facture', label: 'Numéro', value: controlInvoice.number },
    { section: 'Facture', label: 'Date d’émission', value: formatDate(controlInvoice.date) },
    { section: 'Facture', label: 'Statut', value: statusLabel(controlInvoice.status) },

    { section: 'Client', label: 'Nom', value: client.name },
    { section: 'Client', label: 'Adresse', value: client.address ?? '' },
    { section: 'Client', label: 'Téléphone', value: client.phone ?? '' },
    { section: 'Client', label: 'Email', value: client.email ?? '' },
    { section: 'Client', label: 'NIF', value: client.nif ?? '' },
    { section: 'Client', label: 'Échéance', value: formatDate(controlInvoice.dueDate) },

    { section: 'Conditions', label: 'Mode de paiement', value: company.defaultPaymentMethod },
    { section: 'Conditions', label: 'Détails du paiement', value: company.defaultPaymentDetails },
    { section: 'Conditions', label: 'Banque', value: company.bankName },
    { section: 'Conditions', label: 'Compte bancaire', value: company.bankAccount },
    { section: 'Conditions', label: 'Délai de paiement', value: company.paymentTerms },
    { section: 'Conditions', label: 'Pénalité de retard', value: company.latePenalty },

    { section: 'Tableau', label: 'Colonnes', value: 'DESCRIPTION QTÉ P.U. TOTAL' },

    ...lines.flatMap((line, index) => [
      { section: 'Lignes', label: `Description ${index + 1}`, value: line.description },
      { section: 'Lignes', label: `Prix unitaire ${index + 1}`, value: money(line.unitPrice) },
      { section: 'Lignes', label: `Total ${index + 1}`, value: money(line.total) },
    ]),

    { section: 'Totaux', label: 'Sous-total', value: money(subtotal) },
    { section: 'Totaux', label: 'Remise', value: money(discount) },
    { section: 'Totaux', label: 'Libellé TVA', value: vatLabel },
    { section: 'Totaux', label: 'Montant TVA', value: money(vatAmount) },
    { section: 'Totaux', label: 'Total général', value: money(total) },

    { section: 'Lettres', label: 'Montant en toutes lettres', value: `${numberToFrenchWords(total)} Francs CFA` },

    { section: 'Notes', label: 'Note', value: controlInvoice.notes ?? '' },

    { section: 'Pied de page', label: 'Remerciement', value: company.thanks },
    {
      section: 'Pied de page',
      label: 'Mentions légales',
      value: company.legalMentions,
    },
    {
      section: 'Pied de page',
      label: 'Ligne bancaire',
      value: `${company.bankCode} ${company.bankName} — ${company.bankAccount}`,
    },
  ]
}

/**
 * Valeurs manifestement encore provisoires. Le motif vise les séries de zéros,
 * les groupes « 00 00 » des anciens numéros de téléphone et les mots
 * « à renseigner » / « example ». Le point est exclu du séparateur pour ne pas
 * confondre les montants des mentions légales (1.000.000) avec un placeholder.
 */
const PLACEHOLDER_PATTERN = /(?:0{4,}|0{2}[^\d.]0{2}|renseigner|example|exemple)/i

export function placeholderValues(): { field: string; value: string }[] {
  return Object.entries(company)
    .filter(
      (entry): entry is [string, string] =>
        typeof entry[1] === 'string' && PLACEHOLDER_PATTERN.test(entry[1]),
    )
    .map(([field, value]) => ({ field, value }))
}
