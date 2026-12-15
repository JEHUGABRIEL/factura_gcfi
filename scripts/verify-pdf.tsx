/**
 * Facture de contrôle pour `npm run verify:pdf`.
 *
 * Elle ne sert qu'à la vérification : elle exerce tous les blocs du template
 * GCFI (en-tête, mention ISO, références, tableau bordé, total, montant en
 * lettres, NB, conditions de paiement, signatures, pied de page). Les valeurs
 * attendues sont déduites de `src/config/company.ts`, donc injecter de
 * nouvelles données suffit : rien à mettre à jour ici.
 */
import { localPdf } from '../src/pdf/localPdf'
import { company, numberToFrenchWords } from '../src/config/company'
import type { Invoice } from '../src/db/db'
import { clientName } from '../src/lib/document'


/**
 * Copie du formateur de `supabase/functions/_shared/invoice-pdf.ts` : le script
 * ne peut pas l'importer sans rendre le PDF dépendant du banc. Si le format
 * change d'un côté, la vérification échoue — c'est le signal attendu.
 */
function amount(value: number): string {
  return Math.round(value).toLocaleString('fr-FR').replace(/[\u202f ]/g, '\u00a0')
}

const lines = [
  {
    description: 'Kit Starlink',
    quantity: 1,
    unitPrice: 200000,
    total: 200000,
  },
  {
    description: 'Réabonnement internet du 14/08/26-14/09/2026',
    quantity: 1,
    unitPrice: 85000,
    total: 85000,
  },
]

const subtotal = lines.reduce((sum, line) => sum + line.total, 0)

export const controlInvoice: Invoice = {
  id: 'control-0000-4000-8000-000000000001',
  number: 'N°74/1808/26-GCFI',
  documentType: 'invoice',
  clientType: 'registered',
  clientId: 'control-client',
  clientSnapshot: {
    id: 'control-client',
    name: 'KONAMNA Michel',
    address: 'Rue des Palmiers, quartier Sica, Bangui',
    phone: '+236 75 44 33 22',
    email: 'compta@controle.example',
    nif: 'NIF CLIENT 777',
    createdAt: '2026-11-01T08:00:00.000Z',
    syncStatus: 'synced',
  },
  objectLabel: 'Achat kit Starlink et abonnement internet',
  reference: 'N°0073/D-GCFI/26',
  date: '2026-08-18',
  remindersEnabled: true,
  dueDate: '2026-12-31',
  lines,
  subtotal,
  discount: 0,
  vatRate: 0,
  vatAmount: 0,
  total: subtotal,
  status: 'converted',
  notes: 'Paiement attendu avant la date d’échéance.',
  paymentMethod: 'Par virement bancaire BGFI',
  paymentDetails: '37151239101-82',
  createdAt: '2026-08-18T09:00:00.000Z',
  updatedAt: '2026-08-18T09:00:00.000Z',
  syncStatus: 'synced',
}

export async function renderControlPdf(): Promise<Uint8Array> {
  return new Uint8Array(await (await localPdf(controlInvoice)).arrayBuffer())
}

/** Même facture en brouillon : le filigrane doit y apparaître (ticket 85). */
export async function renderDraftControlPdf(): Promise<Uint8Array> {
  return new Uint8Array(await (await localPdf({ ...controlInvoice, status: 'draft' })).arrayBuffer())
}

export type ExpectedField = { section: string; label: string; value: string }

/** Chaque fragment doit apparaître dans le texte extrait du PDF. */
export function expectedFields(): ExpectedField[] {
  const date = controlInvoice.date.split('-').reverse().join('/')
  const shortDate = date.replace(/\/\d{2}(\d{2})$/, '/$1')

  return [
    { section: 'En-tête', label: 'Nom de l’entreprise', value: company.name },
    { section: 'En-tête', label: 'Sous-titre', value: company.subtitle },
    { section: 'En-tête', label: 'Mention ISO', value: company.isoMention },

    { section: 'Références', label: 'Libellé Réf.', value: 'Réf. :' },
    { section: 'Références', label: 'Réf.', value: controlInvoice.reference ?? '' },
    { section: 'Références', label: 'Date', value: `Date : ${shortDate}` },
    { section: 'Références', label: 'Client', value: `Client : ${clientName(controlInvoice)}` },
    { section: 'Références', label: 'Libellé Objet', value: 'Objet:' },
    { section: 'Références', label: 'Objet', value: controlInvoice.objectLabel ?? '' },

    {
      section: 'Titre',
      label: 'Encadré',
      value: `FACTURE : ${controlInvoice.number}`,
    },

    {
      section: 'Tableau',
      label: 'Colonnes',
      value: 'N° DESIGNATION P.U. HT QTE MONTANT TOTAL HT',
    },

    ...lines.flatMap((line, index) => [
      { section: 'Lignes', label: `Description ${index + 1}`, value: line.description },
      { section: 'Lignes', label: `N° ${index + 1}`, value: String(index + 1) },
      {
        section: 'Lignes',
        label: `P.U. HT ${index + 1}`,
        value: amount(line.unitPrice),
      },
      {
        section: 'Lignes',
        label: `Montant ${index + 1}`,
        value: amount(line.total),
      },
    ]),

    { section: 'Total', label: 'Libellé', value: 'TOTAL HT' },
    { section: 'Total', label: 'Montant final', value: 'Net à payer' },
    {
      section: 'Total',
      label: 'Montant HT',
      value: amount(controlInvoice.subtotal - controlInvoice.discount),
    },

    {
      section: 'Lettres',
      label: 'Phrase',
      value: 'Arrêté la présente facture à la somme de :',
    },
    {
      section: 'Lettres',
      label: 'Montant en lettres',
      value: `${numberToFrenchWords(controlInvoice.total)} Francs CFA`,
    },

    { section: 'Notes', label: 'Libellé NB', value: 'NB :' },
    {
      section: 'Notes',
      label: 'Bloc NB',
      value: controlInvoice.notes ?? '',
    },

    {
      section: 'Conditions',
      label: 'Titre du bloc',
      value: 'Conditions et modalités de paiement',
    },
    {
      section: 'Conditions',
      label: 'En-tête SECRETARIAT',
      value: 'SECRETARIAT',
    },
    { section: 'Conditions', label: 'Bénéficiaire', value: 'GCFI Telecom' },
    {
      section: 'Conditions',
      label: 'Mode de paiement',
      value: controlInvoice.paymentMethod ?? '',
    },
    {
      section: 'Conditions',
      label: 'Détails du paiement',
      value: controlInvoice.paymentDetails ?? '',
    },

    {
      section: 'Signatures',
      label: 'Lieu et date',
      value: `Fait à Bangui, le ${date}`,
    },
    { section: 'Signatures', label: 'Fonction', value: 'Directeur Général' },
    { section: 'Signatures', label: 'Nom du directeur', value: company.directorName },
    { section: 'Clôture', label: 'Merci de votre confiance', value: company.thanks },

    {
      section: 'Pied de page',
      label: 'Mentions légales',
      value: company.legalMentions,
    },
    {
      section: 'Pied de page',
      label: 'Ligne bancaire',
      value: `${company.bankCode} ${company.bankName} – ${company.bankAccount}`,
    },
    { section: 'Pied de page', label: 'Téléphone', value: company.phone },
    { section: 'Pied de page', label: 'Email', value: company.email },
    {
      section: 'Pied de page',
      label: 'RCCM / NIF',
      value: `RCCM : ${company.rccm}    NIF : ${company.nif}`,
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
