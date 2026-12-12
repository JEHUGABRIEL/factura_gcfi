import { Buffer } from 'node:buffer'
import PdfPrinter from 'npm:pdfmake@0.2.20/src/printer.js'
import fonts from 'npm:pdfmake@0.2.20/build/vfs_fonts.js'
import { company, numberToFrenchWords } from '../_shared/company.ts'

interface InvoiceRow {
  number: string
  document_type: string
  date: string
  client_type: string
  client_snapshot: { name: string }
  walkin_client: { name: string } | null
  reference: string | null
  object_label: string | null
  lines: { description: string; quantity: number; unitPrice: number; total: number }[]
  subtotal: number
  discount: number
  vat_rate: number
  vat_amount: number
  total: number
  notes: string | null
  payment_method: string | null
  payment_details: string | null
}

const printer = new PdfPrinter({ Roboto: {
  normal: Buffer.from(fonts['Roboto-Regular.ttf'], 'base64'),
  bold: Buffer.from(fonts['Roboto-Medium.ttf'], 'base64'),
} })
// Logo vectoriel GCFI utilisé sur le papier à en-tête (public/logo.svg).
const logo = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <path fill="#C8102E" d="M179.9 26.0 L385.2 40.2 L395.8 43.7 L381.6 50.8 L417.0 57.8 L371.0 132.2 L225.9 132.2 L187.0 164.0 L187.0 365.7 L169.3 386.9 L95.0 316.2 L91.5 107.4 L151.6 40.2 Z" />
  <path fill="#0A0A0A" d="M268.4 185.2 L420.5 192.3 L420.5 358.6 L378.1 401.1 L300.2 397.5 L257.8 486.0 L250.7 319.7 L342.7 312.6 L339.2 263.1 L300.2 256.0 Z" />
</svg>`

const amount = (value: number) => Math.round(value).toLocaleString('fr-FR')

/**
 * Compose la signature et le cachet dans un seul SVG : pdfmake sait faire
 * tourner un groupe SVG, mais ignore une propriété de rotation sur une image.
 * La signature reste au-dessus de « LE DIRECTEUR » ; le cachet la chevauche
 * légèrement avec une rotation de 5° pour un rendu naturel.
 */
function signatureStamp(images: { signature: Buffer; cachet: Buffer }) {
  const signature = images.signature.toString('base64')
  const cachet = images.cachet.toString('base64')

  return `<svg xmlns="http://www.w3.org/2000/svg" width="230" height="95" viewBox="0 0 230 95">
    <image href="data:image/png;base64,${signature}" x="20" y="0" width="140" height="80" preserveAspectRatio="xMidYMid meet"/>
    <g transform="rotate(5 172.5 51.5)">
      <image href="data:image/png;base64,${cachet}" x="125" y="25" width="95" height="53" preserveAspectRatio="xMidYMid meet"/>
    </g>
  </svg>`
}

export async function renderSignedPdf(row: InvoiceRow, images: { signature: Buffer; cachet: Buffer }) {
  const date = row.date.split('-').reverse().join('/')
  const title = (row.document_type === 'proforma' ? 'PROFORMA ' : 'FACTURE ') + row.number
  const name = row.client_type === 'walkin' ? row.walkin_client?.name ?? row.client_snapshot.name : row.client_snapshot.name
  const heading = { text: title, bold: true, fontSize: 16, margin: [0, 14, 0, 10] }
  const totals = [['Total HT', amount(row.subtotal)]]
  if (row.discount) totals.push(['Remise', amount(row.discount)], ['Net HT', amount(row.subtotal - row.discount)])
  if (row.vat_amount || row.vat_rate) totals.push([`TVA (${row.vat_rate} %)`, amount(row.vat_amount)])
  totals.push(['Net à payer', amount(row.total) + ' FCFA'])
  const pdf = printer.createPdfKitDocument({
    info: { title, author: company.name },
    pageSize: 'A4', pageMargins: [34, 32, 34, 88],
    defaultStyle: { font: 'Roboto', fontSize: 10 },
    background: {
      absolutePosition: { x: 100, y: 280 },
      svg: `<svg xmlns="http://www.w3.org/2000/svg" width="290" height="240">
        <g transform="rotate(-25 145 120)" opacity="0.10">
          <g transform="translate(0 58) scale(0.24)">${logo}</g>
          <text x="110" y="125" font-size="66" font-weight="bold" fill="#9A5345">CFI</text>
          <text x="110" y="160" font-size="34" fill="#606060">Telecom</text>
        </g></svg>`,
    },
    footer: { margin: [34, 5], fontSize: 7, stack: [company.legalMentions,
      `${company.bankCode} ${company.bankName} — ${company.bankAccount}`,
      `Tél. ${company.phone} · ${company.email} · RCCM ${company.rccm} · NIF ${company.nif}`] },
    content: [
      { columns: [{ svg: logo, width: 40 }, { margin: [2, 3, 0, 0], stack: [
        { text: [{ text: company.name.split(' ')[0] + ' ' }, { text: company.name.split(' ').slice(1).join(' '), color: '#C8102E' }], fontSize: 16, bold: true },
        { text: company.subtitle, bold: true },
        { table: { widths: ['*'], body: [[{ text: company.isoMention, color: 'white', fillColor: '#0A0A0A', fontSize: 9 }]] },
          layout: { hLineWidth: (i: number) => i === 0 ? 1.6 : 0, hLineColor: () => '#C8102E', vLineWidth: () => 0 } },
      ] }] }, heading,
      `Réf. : ${row.reference || '—'}`, `Date : ${date}`, `Client : ${name}`, `Objet : ${row.object_label || '—'}`,
      { margin: [0, 10], table: { headerRows: 1, widths: [20, '*', 64, 36, 76], body: [
        ['N°', 'Désignation', 'P.U. HT', 'Qté', 'Montant HT'],
        ...row.lines.map((l, i) => [String(i + 1), String(l.description || '—'), amount(l.unitPrice), String(l.quantity), amount(l.total)]),
      ] } },
      { alignment: 'right', stack: totals.map(([label, value]) => label + ' : ' + value) },
      { margin: [0, 8], text: `Arrêté la présente facture à la somme de : ${numberToFrenchWords(Math.round(row.total))} Francs CFA` },
      row.notes ? 'NB : ' + row.notes : '',
      { text: 'Conditions et modalités de paiement', bold: true, margin: [0, 8, 0, 2] },
      // Même règle que le PDF papier : le repli ne s'applique qu'à une facture
      // sans moyen de paiement (« En espèce » garde un détail vide).
      (row.payment_method || company.defaultPaymentMethod) + ' — ' +
        (row.payment_method ? (row.payment_details ?? '') : company.defaultPaymentDetails),
      { unbreakable: true, margin: [0, 12, 0, 0], alignment: 'right', stack: [
        'Fait à Bangui, le ' + date, 'Directeur Général',
        { width: 230, alignment: 'center', stack: [
          { svg: signatureStamp(images), width: 230 },
          { text: 'LE DIRECTEUR', bold: true, alignment: 'center', margin: [0, 2, 0, 0] },
          { text: company.directorName, alignment: 'center', margin: [0, 2, 0, 0] },
        ] },
      ] },
      { text: company.thanks, alignment: 'center', margin: [0, 10] },
    ],
  })
  const chunks: Buffer[] = []
  pdf.end()
  for await (const chunk of pdf) chunks.push(chunk)
  return Buffer.concat(chunks).toString('base64')
}
