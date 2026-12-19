import { company, numberToFrenchWords } from './company.ts'
import {
  companyHeaderDefinition,
  companyLegalTableDefinition,
  paperFonts,
  signatureStamp,
  type SigningImages,
} from './invoice-pdf.ts'

export { paperFonts }

export type ReceiptPayment = {
  id: string
  amount: number
  date: string
  created_at: string
}

export type PaymentReceiptData = {
  receiptNumber: string
  invoiceNumber: string
  invoiceReference: string
  clientName: string
  paymentId: string
  paymentAmount: number
  paymentDate: string
  paymentMethod: string
  paymentReference: string
  balanceAfter: number
}

export function calculateBalanceAfterPayment(
  invoiceTotal: number,
  payments: ReceiptPayment[],
  paymentId: string,
): number {
  const ordered = payments
    .filter((payment) => Number.isSafeInteger(Number(payment.amount)) && Number(payment.amount) > 0)
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date) || a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))
  const targetIndex = ordered.findIndex((payment) => payment.id === paymentId)
  if (targetIndex < 0) throw new Error('Paiement introuvable dans les paiements actifs.')
  const paidAfterTarget = ordered
    .slice(0, targetIndex + 1)
    .reduce((sum, payment) => sum + Number(payment.amount), 0)
  return Number(invoiceTotal) - paidAfterTarget
}

const amount = (value: number) => Math.round(value).toLocaleString('fr-FR').replace(/[\u202f ]/g, '\u00a0')
const dateLabel = (value: string) => new Date(value).toLocaleDateString('fr-FR', { timeZone: 'Africa/Bangui' })

export function paymentReceiptDefinition(data: PaymentReceiptData, images: SigningImages) {
  const red = '#C8102E'
  const legal = companyLegalTableDefinition()
  return {
    info: { title: `REÇU DE PAIEMENT ${data.receiptNumber}`, author: company.name },
    pageSize: 'A4',
    pageMargins: [34, 34, 34, 105],
    defaultStyle: { font: 'Papier', fontSize: 11 },
    footer: (page: number, pages: number) => ({ margin: [30, 8], stack: [
      ...(page === pages ? [{ text: company.thanks, alignment: 'center', margin: [0, 6] }] : []),
      { absolutePosition: { x: 26, y: 43 }, table: { widths: [535], body: [[legal]] }, layout: { hLineColor: () => red, vLineColor: () => red, hLineWidth: () => 1.4, vLineWidth: () => 1.4 } },
    ] }),
    content: [
      companyHeaderDefinition(),
      { margin: [0, 30, 0, 20], table: { widths: ['*'], body: [[{ text: 'REÇU DE PAIEMENT', alignment: 'center', fontSize: 16, bold: true, margin: [0, 8] }]] } },
      { columns: [{ text: 'N° du reçu', bold: true, width: 110 }, { text: data.receiptNumber, bold: true, color: red }] },
      { margin: [0, 7, 0, 0], columns: [{ text: 'Facture', bold: true, width: 110 }, { text: data.invoiceNumber }] },
      { margin: [0, 4, 0, 0], columns: [{ text: 'Référence facture', bold: true, width: 110 }, { text: data.invoiceReference || data.invoiceNumber }] },
      { margin: [0, 4, 0, 0], columns: [{ text: 'Client', bold: true, width: 110 }, { text: data.clientName }] },
      { margin: [0, 20, 0, 8], text: `Nous reconnaissons avoir reçu de ${data.clientName} le paiement ci-dessous :`, alignment: 'justify' },
      { table: { widths: [145, '*'], body: [
        [{ text: 'Montant payé', bold: true }, { text: `${amount(data.paymentAmount)} FCFA`, bold: true, color: red }],
        [{ text: 'En toutes lettres', bold: true }, numberToFrenchWords(Math.round(data.paymentAmount)) + ' francs CFA'],
        [{ text: 'Date du paiement', bold: true }, dateLabel(data.paymentDate)],
        [{ text: 'Moyen de paiement', bold: true }, data.paymentMethod],
        [{ text: 'Référence du paiement', bold: true }, data.paymentReference || '—'],
        [{ text: 'Solde après paiement', bold: true }, { text: `${amount(data.balanceAfter)} FCFA`, bold: true }],
      ] }, layout: { hLineColor: () => '#777777', vLineColor: () => '#777777', hLineWidth: () => 0.6, vLineWidth: () => 0.6, paddingLeft: () => 8, paddingRight: () => 8, paddingTop: () => 7, paddingBottom: () => 7 } },
      { margin: [0, 45, 0, 0], columns: [{ text: '', width: '*' }, { width: 230, alignment: 'center', stack: [
        { text: `Fait à Bangui, le ${dateLabel(data.paymentDate)}`, bold: true, margin: [0, 0, 0, 8] },
        { text: 'Directeur Général', italics: true },
        { margin: [0, 8, 0, 0], table: { widths: ['*'], body: [[{ stack: [
          { svg: signatureStamp(images), width: 195, alignment: 'center' },
          { text: 'LE DIRECTEUR', bold: true, alignment: 'center', margin: [0, 1, 0, 6] },
        ] }]] }, layout: { hLineColor: () => '#111111', vLineColor: () => '#111111', hLineWidth: () => 0.8, vLineWidth: () => 0.8 } },
        { text: company.directorName, bold: true, alignment: 'center', margin: [0, 8, 0, 0] },
      ] }], unbreakable: true },
    ],
  }
}
