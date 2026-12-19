import { company, numberToFrenchWords } from './company.ts'
import { needsSignedPdf } from './signed-status.ts'
import { gcfiLogoSvg } from './gcfi-logo.ts'

export interface InvoiceRow {
  status: string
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
  payments?: { date: string; amount: number; payment_method: string }[]
  total_paid?: number
  balance?: number
}

export const paperFonts = { Papier: { normal: 'Times-Roman', bold: 'Times-Bold', italics: 'Times-Italic', bolditalics: 'Times-BoldItalic' } }
const logo = gcfiLogoSvg(512, 512, '-200 -56 1120 1120')
const headerLogo = gcfiLogoSvg()
const red = '#C8102E'

const amount = (value: number) => Math.round(value).toLocaleString('fr-FR').replace(/[\u202f ]/g, '\u00a0')

/**
 * Compose la signature et le cachet dans un seul SVG : pdfmake sait faire
 * tourner un groupe SVG, mais ignore une propriété de rotation sur une image.
 * La signature reste au-dessus de « LE DIRECTEUR » ; le cachet la chevauche
 * légèrement avec une rotation de 5° pour un rendu naturel.
 */
export function signatureStamp({ signature, cachet }: SigningImages) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="340" height="190" viewBox="0 0 340 190">
    <g transform="rotate(5 192 95)">
      <image href="data:image/png;base64,${cachet}" x="56" y="19" width="272" height="152" preserveAspectRatio="xMidYMid meet"/>
    </g>
    <image href="data:image/png;base64,${signature}" x="45" y="41" width="143" height="89" preserveAspectRatio="xMidYMid meet"/>
  </svg>`
}

export type SigningImages = { signature: string; cachet: string }

function invoiceSigningArtwork({ signature, cachet }: SigningImages) {
  // Le PNG du cachet est déjà incliné. Le redresser avant de le superposer au paraphe.
  return `<svg xmlns="http://www.w3.org/2000/svg" width="274" height="140" viewBox="0 0 274 140">
    <g transform="rotate(15 151.5 59.25)">
      <image href="data:image/png;base64,${cachet}" x="39" y="3" width="225" height="112.5" preserveAspectRatio="xMidYMid meet"/>
    </g>
    <image href="data:image/png;base64,${signature}" x="15.5" y="20" width="165" height="111" preserveAspectRatio="xMidYMid meet"/>
  </svg>`
}

export function companyHeaderDefinition(withIso = true) {
  return { columnGap: 5, columns: [{ svg: headerLogo, width: 35, margin: [0, -10, 0, 0] }, { width: 435, stack: [
    { text: [{ text: company.name.split(' ')[0] + ' ' }, { text: company.name.split(' ').slice(1).join(' '), color: red }], fontSize: 16, bold: true },
    { text: company.subtitle, fontSize: 16, bold: true, characterSpacing: 0.854 },
    { canvas: [{ type: 'rect', x: 2, y: 0, w: 433, h: 1.5, color: red }], margin: [0, 0, 0, 3] },
    ...(withIso
      ? [{ margin: [-17, 0, 0, 0], table: { widths: ['*'], body: [[{ text: company.isoMention, color: 'white', fillColor: 'black', italics: true, alignment: 'center', characterSpacing: 0.84, noWrap: true }]] }, layout: 'noBorders' }]
      : [{ canvas: [{ type: 'rect', x: 2, y: 0, w: 433, h: 2, color: 'black' }] }]),
  ] }] }
}

export function companyLegalTableDefinition() {
  return { fontSize: 6.5, table: { widths: [314, 202], body: [[
    company.legalMentions,
    [company.bankCode + ' ' + company.bankName + ' – ' + company.bankAccount,
      'Tél. : ' + company.phone, 'Email : ' + company.email, 'RCCM : ' + company.rccm + '    NIF : ' + company.nif],
  ]] } }
}

export function invoiceDefinition(row: InvoiceRow, images?: SigningImages) {
  const signed = needsSignedPdf(row.status)
  if (signed && !images) throw new Error('Signature et cachet requis pour ce document.')
  const awaitingSignature = ['draft', 'pending_approval', 'rejected'].includes(row.status)
  const date = row.date.split('-').reverse().join('/')
  const shortDate = date.replace(/\/\d{2}(\d{2})$/, '/$1')
  const watermarkScale = 1.5
  const title = (row.document_type === 'proforma' ? 'PROFORMA : ' : 'FACTURE : ') + row.number
  const name = row.client_type === 'walkin' ? row.walkin_client?.name ?? row.client_snapshot.name : row.client_snapshot.name
  const references = [
    ['Réf.', row.reference?.trim() || row.number],
    ['Date', shortDate],
    ['Client', name],
    ['Objet', row.object_label || '—'],
  ]
  const totalRow = (label: string, value: number, highlighted = false) => [
    { text: label, colSpan: 4, alignment: 'right', bold: true, italics: highlighted, color: highlighted ? red : 'black' },
    {}, {}, {},
    { text: amount(value), alignment: 'right', bold: true, italics: highlighted, color: highlighted ? red : 'black' },
  ]
  const legal = companyLegalTableDefinition()
  const signatureBlock = { columns: [{ text: '', width: '*' }, signed && images ? {
    width: 274,
    alignment: 'center',
    stack: [
      { text: 'Fait à Bangui, le ' + date, bold: true, margin: [39, 0, 10, 2] },
      { text: 'Directeur Général', italics: true, margin: [39, 0, 10, 0] },
      { svg: invoiceSigningArtwork(images), width: 274, margin: [0, -13, 0, 0] },
      { text: company.directorName, bold: true, noWrap: true, margin: [54, -38, 0, 15] },
    ],
  } : { width: 180, alignment: 'right', stack: [
    { text: 'Fait à Bangui, le ' + date, bold: true, margin: [0, 0, 0, 4] },
    { text: 'Directeur Général', italics: true },
    ...(awaitingSignature ? [{ text: 'En attente de signature', color: '#777777', italics: true, margin: [0, 10, 0, 0] }] : []),
    { text: company.directorName, bold: true, margin: [0, 38, 0, 0] },
  ] }] }
  return {
    info: { title, author: company.name }, pageSize: 'A4', pageMargins: [30, 30, 30, 132],
    defaultStyle: { font: 'Papier', fontSize: 10 },
    background: { absolutePosition: { x: 50, y: 112 },
      svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${340 * watermarkScale}" height="${320 * watermarkScale}" viewBox="0 0 340 320">
        <g transform="rotate(-45 170 160)" opacity="0.18">
          <g transform="translate(-9 101) scale(0.27)">${logo}</g>
          <text x="113" y="171" font-size="76" font-weight="bold" fill="#0A0A0A"><tspan fill="${red}">C</tspan><tspan x="166">FI</tspan></text>
          <text x="120" y="207" font-size="38" fill="#0A0A0A">Telecom</text>
        </g></svg>` },
    watermark: row.status === 'cancelled'
      ? { text: 'ANNULÉ', color: '#C8102E', opacity: 0.28, angle: -45, fontSize: 52 }
      : awaitingSignature ? { text: 'BROUILLON', color: '#888888', opacity: 0.15, angle: -45, fontSize: 52 } : undefined,
    footer: (page: number, pages: number) => ({ margin: [30, 8], stack: [
      ...(page === pages ? [{ text: company.thanks, alignment: 'center', margin: [0, 6] }] : []),
      { absolutePosition: { x: 26, y: 63 }, table: { widths: [535], body: [[legal]] }, layout: { hLineColor: () => red, vLineColor: () => red, hLineWidth: () => 1.4, vLineWidth: () => 1.4 } },
    ] }),
    content: [
      companyHeaderDefinition(),
      { margin: [5, 23, 0, 0], stack: references.map(([label, value]) => ({ bold: true, margin: [0, 0, 0, 2], columns: [{ text: label, width: 31, decoration: 'underline' }, { text: ':', width: 8 }, { text: value, width: '*' }] })) },
      { margin: [45, 16], table: { widths: ['*'], body: [[{ text: title, alignment: 'center', fontSize: 14, bold: true }]] } },
      { table: { headerRows: 1, dontBreakRows: true, widths: ['5%', '55%', '15%', '10%', '15%'], body: [
        ['N°', 'DESIGNATION', 'P.U. HT', 'QTE', 'MONTANT\nTOTAL HT'].map(text => ({ text, alignment: 'center', bold: true, margin: text.includes('\n') ? [0, 2, 0, 2] : [0, 6.5, 0, 6.5] })),
        ...row.lines.map((l, i) => [String(i + 1), l.description || '—', { text: amount(l.unitPrice), alignment: 'right' },
          { text: String(l.quantity).padStart(2, '0'), alignment: 'center' }, { text: amount(l.total), alignment: 'right' }]),
        totalRow('TOTAL HT', row.subtotal, true),
        ...(row.discount ? [totalRow('Remise', -row.discount), totalRow('Net HT', row.subtotal - row.discount)] : []),
        ...(row.vat_amount ? [totalRow('TVA (' + row.vat_rate + ' %)', row.vat_amount)] : []),
        totalRow('Net à payer', row.total),
      ] } },
      ...(row.document_type === 'invoice' && (row.total_paid ?? 0) > 0 ? [
        { text: 'Paiements', bold: true, margin: [0, 10, 0, 3] },
        { columns: [{ text: 'Total payé : ' + amount(row.total_paid ?? 0), bold: true }, { text: 'Solde restant : ' + amount(row.balance ?? row.total), bold: true, alignment: 'right' }] },
        ...(row.payments ?? []).map(payment => ({ columns: [formatPaymentDate(payment.date), amount(payment.amount) + ' FCFA', payment.payment_method] })),
      ] : []),
      ...(row.status === 'paid' && (row.balance ?? row.total) <= 0
        ? [{ text: 'FACTURE ACQUITTÉE', alignment: 'center', bold: true, color: '#16803c', margin: [0, 8, 0, 0] }]
        : []),
      { margin: [0, 10], bold: true, text: 'Arrêté la présente facture à la somme de : ' + numberToFrenchWords(Math.round(row.total)) + ' Francs CFA' },
      row.notes ? 'NB : ' + row.notes : '',
      ...(row.document_type === 'invoice' ? [
        { text: 'Conditions et modalités de paiement', bold: true, margin: [0, 10, 0, 2] },
        { table: { widths: [130, 112], body: [['SECRETARIAT', 'GCFI Telecom'], [row.payment_method || company.defaultPaymentMethod,
          row.payment_method ? row.payment_details ?? '' : company.defaultPaymentDetails]] } },
      ] : []),
      { ...signatureBlock, margin: [0, 55, 0, 0], unbreakable: true },
    ],
  }
}

function formatPaymentDate(value: string) {
  return new Date(value).toLocaleDateString('fr-FR', { timeZone: 'Africa/Bangui' })
}
