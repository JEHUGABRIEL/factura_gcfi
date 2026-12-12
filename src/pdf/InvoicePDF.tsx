import { Document, Font, Image, Page, StyleSheet, Text, View } from '@react-pdf/renderer'
import { company, numberToFrenchWords } from '../config/company'
import type { Invoice, InvoiceLine } from '../db/db'
import {
  clientName,
  documentLabel,
  formatShortDate,
  taxSummary,
} from '../lib/document'

type Props = {
  invoice: Invoice
}

const BRAND_RED = '#C8102E'
const BRAND_BLACK = '#0A0A0A'

/**
 * Polices du modèle papier. Le corps des factures utilise Montserrat ; l'en-tête
 * et le filigrane gardent « DM Serif Display », servie en TTF depuis
 * `public/fonts` et enregistrée une fois pour react-pdf.
 */
const BODY_FONT = 'Montserrat'
const DISPLAY_FONT = 'DM Serif Display'

function fontUrl(file: string): string {
  return new URL(`${import.meta.env.BASE_URL}fonts/${file}`, window.location.href).href
}

Font.register({
  family: BODY_FONT,
  fonts: [
    { src: fontUrl('montserrat-regular.ttf') },
    { src: fontUrl('montserrat-bold.ttf'), fontWeight: 700 },
    { src: fontUrl('montserrat-italic.ttf'), fontStyle: 'italic' },
    {
      src: fontUrl('montserrat-bold-italic.ttf'),
      fontWeight: 700,
      fontStyle: 'italic',
    },
  ],
})

Font.register({
  family: DISPLAY_FONT,
  // L'italique est un vrai fichier : react-pdf n'incline pas une police.
  fonts: [
    { src: fontUrl('dm-serif-display-regular.ttf') },
    { src: fontUrl('dm-serif-display-italic.ttf'), fontStyle: 'italic' },
  ],
})

/**
 * Largeurs des 5 colonnes du tableau, en points. La somme vaut 535, soit la
 * largeur utile de la page A4 (595,28 − 2 × 30 de marge).
 */
const COL = { number: 34, designation: 245, price: 90, quantity: 44, total: 122 }

const BORDER = 0.7
const RULE = '#000000'

/**
 * Montant des modèles GCFI : groupes de trois chiffres, sans décimale ni
 * suffixe (le « Francs CFA » n'apparaît que dans le montant en lettres).
 * Le séparateur est une espace simple : react-pdf normalise U+202F et U+00A0.
 */
function amount(value: number): string {
  const rounded = Math.round(value)
  const grouped = Math.abs(rounded)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
  return `${rounded < 0 ? '-' : ''}${grouped}`
}

/** Taux lisible : 19 → « 19 », 19.5 → « 19,5 ». */
function rateLabel(rate: number): string {
  return String(Number(rate.toFixed(2))).replace('.', ',')
}

const styles = StyleSheet.create({
  page: {
    paddingTop: 24,
    paddingHorizontal: 30,
    // Réserve la place de l'encadré de pied de page (absolu, ~60 pt).
    paddingBottom: 96,
    // Corps du document en Montserrat. L'en-tête et le filigrane gardent
    // explicitement la police d'affichage du papier.
    fontFamily: BODY_FONT,
    fontSize: 8.5,
    color: BRAND_BLACK,
    backgroundColor: '#FFFFFF',
  },

  // Filigrane : premier enfant de la page, donc peint sous le contenu.
  watermarkLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  watermarkContent: {
    position: 'absolute', top: 335, left: 110, width: 280,
    alignItems: 'center', transform: 'rotate(-25deg)',
  },
  watermarkRow: { flexDirection: 'row', alignItems: 'center', opacity: 0.36 },
  watermarkTextCol: { marginLeft: 5, width: 155 },
  watermarkLogo: { width: 77, height: 108, objectFit: 'contain' },
  watermarkGCFI: { fontSize: 68, fontFamily: DISPLAY_FONT, fontWeight: 'bold' },
  wmC: { color: '#E39A85' },
  wmFI: { color: '#B9BDB7' },
  watermarkTelecom: { fontSize: 35, fontFamily: DISPLAY_FONT, color: '#C4C6C2' },
  draftWatermark: {
    fontSize: 48,
    fontFamily: DISPLAY_FONT,
    color: '#D0D0D0',
  },

  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  /** Monogramme du papier : ~36 × 51 pt, aligné sur le haut du nom. */
  logo: {
    width: 36.4,
    height: 51,
    marginTop: 3,
    objectFit: 'contain',
  },
  headerText: {
    flex: 1,
    // Le viewBox du monogramme est recadré sur le dessin : plus de vide à
    // compenser, il suffit de la marge du papier (~2,5 pt).
    marginLeft: 2.5,
  },
  companyName: {
    fontSize: 16,
    fontFamily: DISPLAY_FONT,
    fontWeight: 'bold',
  },
  cnBlack: {
    color: BRAND_BLACK,
  },
  cnRed: {
    color: BRAND_RED,
  },
  /** Sur le papier, « Firme en Informatique » est noir (pas rouge). */
  companySubtitle: {
    fontSize: 14,
    fontFamily: DISPLAY_FONT,
    fontWeight: 'bold',
    color: BRAND_BLACK,
  },

  headerRule: { height: 1.6, backgroundColor: BRAND_RED },
  /** Bande noire pleine largeur, texte blanc italique. */
  isoBar: {
    width: '100%',
    marginTop: 1,
    backgroundColor: BRAND_BLACK,
    paddingVertical: 1,
    paddingHorizontal: 6,
  },
  isoText: {
    fontSize: 11,
    fontFamily: DISPLAY_FONT,
    fontStyle: 'italic',
    color: '#FFFFFF',
  },

  infoBlock: {
    marginTop: 16,
  },
  infoLine: {
    flexDirection: 'row',
    marginBottom: 3,
  },
  infoLabel: {
    width: 46,
    fontSize: 8.5,
    fontWeight: 'bold',
    textDecoration: 'underline',
  },
  infoValue: {
    flex: 1,
    fontSize: 8.5,
    fontWeight: 'bold',
  },

  titleBox: {
    alignSelf: 'center',
    marginTop: 12,
    borderWidth: BORDER,
    borderColor: RULE,
    paddingVertical: 5,
    paddingHorizontal: 26,
  },
  titleText: {
    fontSize: 12,
    fontWeight: 'bold',
    textAlign: 'center',
  },

  table: {
    marginTop: 14,
    borderWidth: BORDER,
    borderColor: RULE,
  },
  tableHeaderRow: {
    flexDirection: 'row',
    borderBottomWidth: BORDER,
    borderBottomColor: RULE,
  },
  tableRow: {
    flexDirection: 'row',
    borderBottomWidth: BORDER,
    borderBottomColor: RULE,
  },
  cell: {
    paddingVertical: 3,
    paddingHorizontal: 4,
    borderRightWidth: BORDER,
    borderRightColor: RULE,
  },
  cellLast: {
    borderRightWidth: 0,
  },
  headerCell: {
    fontSize: 8,
    fontWeight: 'bold',
    textAlign: 'center',
  },
  cellNumber: {
    width: COL.number,
    textAlign: 'center',
  },
  cellDesignation: {
    width: COL.designation,
  },
  cellPrice: {
    width: COL.price,
    textAlign: 'right',
  },
  cellQuantity: {
    width: COL.quantity,
    textAlign: 'center',
  },
  cellTotal: {
    width: COL.total,
    textAlign: 'right',
  },

  totalRow: {
    flexDirection: 'row',
  },
  totalRowBordered: {
    flexDirection: 'row',
    borderTopWidth: BORDER,
    borderTopColor: RULE,
  },
  totalLabelCell: {
    width: COL.number + COL.designation + COL.price + COL.quantity,
    paddingVertical: 3,
    paddingHorizontal: 4,
    borderRightWidth: BORDER,
    borderRightColor: RULE,
    alignItems: 'flex-end',
  },
  totalLabel: {
    fontSize: 8.5,
    fontWeight: 'bold',
    fontStyle: 'italic',
    color: BRAND_RED,
  },
  totalValueCell: {
    width: COL.total,
    paddingVertical: 3,
    paddingHorizontal: 4,
  },
  totalValue: {
    fontSize: 8.5,
    fontWeight: 'bold',
    fontStyle: 'italic',
    color: BRAND_RED,
    textAlign: 'right',
  },

  words: {
    marginTop: 12,
    fontSize: 8.5,
    fontWeight: 'bold',
  },
  wordsAmount: {
    color: BRAND_RED,
  },

  notesBlock: {
    marginTop: 10,
    flexDirection: 'row',
  },
  notesLabel: {
    fontSize: 8.5,
    fontWeight: 'bold',
  },
  notesText: {
    flex: 1,
    fontSize: 8,
  },

  paymentTitle: {
    marginTop: 12,
    marginBottom: 3,
    fontSize: 8.5,
    fontWeight: 'bold',
    textDecoration: 'underline',
  },
  paymentTable: {
    width: 280,
    borderWidth: BORDER,
    borderColor: RULE,
  },
  paymentRow: {
    flexDirection: 'row',
    borderBottomWidth: BORDER,
    borderBottomColor: RULE,
  },
  paymentRowLast: {
    flexDirection: 'row',
  },
  paymentCellLeft: {
    width: 130,
    paddingVertical: 2.5,
    paddingHorizontal: 4,
    borderRightWidth: BORDER,
    borderRightColor: RULE,
    fontSize: 8,
    fontWeight: 'bold',
  },
  paymentCellRight: {
    width: 150,
    paddingVertical: 2.5,
    paddingHorizontal: 4,
    fontSize: 8,
  },

  signature: {
    marginTop: 14,
    alignItems: 'flex-end',
  },
  signatureBlock: {
    width: 210,
    alignItems: 'center',
  },
  signaturePlace: {
    width: 210,
    fontSize: 8,
    fontWeight: 'bold',
    textAlign: 'right',
  },
  signatureRole: {
    width: 210,
    marginTop: 2,
    fontSize: 8,
    fontWeight: 'bold',
    fontStyle: 'italic',
    textAlign: 'right',
  },
  signatureFrame: {
    width: 170,
    marginTop: 6,
    borderWidth: BORDER,
    borderColor: RULE,
    paddingVertical: 4,
    paddingHorizontal: 6,
    alignItems: 'center',
  },
  signatureLogo: {
    width: 26,
    height: 26,
    objectFit: 'contain',
  },
  signatureLabel: {
    marginTop: 2,
    fontSize: 8.5,
    fontWeight: 'bold',
  },
  directorName: {
    marginTop: 6,
    width: 210,
    fontSize: 8.5,
    fontWeight: 'bold',
    textAlign: 'right',
  },
  /** « Merci de votre confiance », centré au-dessus du pied de page. */
  thanks: {
    marginTop: 16,
    fontSize: 8,
    fontWeight: 'bold',
    textAlign: 'center',
  },

  footer: {
    position: 'absolute',
    bottom: 16,
    left: 30,
    right: 30,
    borderWidth: BORDER,
    borderColor: RULE,
  },
  footerInner: {
    flexDirection: 'row',
    borderWidth: 3,
    borderColor: BRAND_RED,
    margin: 6,
  },
  footerLeft: {
    flex: 1,
    padding: 5,
    borderRightWidth: BORDER,
    borderRightColor: RULE,
  },
  footerRight: {
    width: 190,
    padding: 5,
  },
  footerText: {
    fontSize: 5.8,
    color: '#333333',
    lineHeight: 1.3,
  },
  footerStrong: {
    fontSize: 5.8,
    color: '#333333',
    lineHeight: 1.3,
    fontWeight: 'bold',
  },
})

export function InvoicePage({ invoice }: Props) {
  const logoUrl = new URL(
    `${import.meta.env.BASE_URL}logo.svg`,
    window.location.href,
  ).href
  const logoGrayUrl = new URL(
    `${import.meta.env.BASE_URL}logo-gray.svg`,
    window.location.href,
  ).href

  const label = documentLabel(invoice)
  const client = clientName(invoice)
  const shortDate = formatShortDate(invoice.date)
  const tax = taxSummary(invoice)
  const paymentMethod = invoice.paymentMethod || company.defaultPaymentMethod
  // Le repli ne vaut que pour une facture sans moyen de paiement : « En espèce »
  // a volontairement un détail vide, il ne doit pas afficher le numéro Orange.
  const paymentDetails = invoice.paymentMethod
    ? (invoice.paymentDetails ?? '')
    : company.defaultPaymentDetails
  // Le montant en lettres suit toujours le total final (TTC si TVA), jamais
  // le sous-total hors taxes.
  const amountInWords = `${numberToFrenchWords(Math.round(tax.total))} Francs CFA`
  const hasAdjustments = invoice.discount > 0 || tax.showsVat
  const vatLabel =
    tax.vatRate > 0 ? `TVA (${rateLabel(tax.vatRate)} %)` : 'TVA'
  const lastLineIndex = invoice.lines.length - 1

  function renderLine(line: InvoiceLine, index: number) {
    return (
      <View key={`${line.description}-${index}`} style={styles.tableRow} wrap={false}>
        <Text style={[styles.cell, styles.cellNumber]}>{index + 1}</Text>
        <Text style={[styles.cell, styles.cellDesignation]}>
          {line.description || '—'}
        </Text>
        <Text style={[styles.cell, styles.cellPrice]}>{amount(line.unitPrice)}</Text>
        {/* Les modèles GCFI impriment la quantité sur deux chiffres (01). */}
        <Text style={[styles.cell, styles.cellQuantity]}>
          {String(line.quantity).padStart(2, '0')}
        </Text>
        <Text style={[styles.cell, styles.cellLast, styles.cellTotal]}>
          {amount(line.total)}
        </Text>
      </View>
    )
  }

  return (
    <Page size="A4" style={styles.page}>
        {/* `fixed` : le filigrane est repris sur chaque page du document. */}
        <View style={styles.watermarkLayer} fixed>
          <View style={styles.watermarkContent}>
            {(invoice.status === 'draft' || invoice.status === 'rejected') && (
              <Text style={styles.draftWatermark}>BROUILLON</Text>
            )}
            <View style={styles.watermarkRow}>
              <Image src={logoGrayUrl} style={styles.watermarkLogo} />
              <View style={styles.watermarkTextCol}>
                <Text style={styles.watermarkGCFI}>
                  <Text style={styles.wmC}>C</Text>
                  <Text style={styles.wmFI}>FI</Text>
                </Text>
                <Text style={styles.watermarkTelecom}>Telecom</Text>
              </View>
            </View>
          </View>
        </View>

        <View style={styles.header}>
          <Image src={logoUrl} style={styles.logo} />
          <View style={styles.headerText}>
            <Text style={styles.companyName}>
              <Text style={styles.cnBlack}>{company.name.split(' ')[0]}</Text>
              {/* L'espace est rétabli explicitement entre les deux runs :
                  react-pdf ne l'ajoute pas, le nom se lirait d'un seul bloc. */}
              <Text style={styles.cnRed}>
                {` ${company.name.split(' ').slice(1).join(' ')}`}
              </Text>
            </Text>
            <Text style={styles.companySubtitle}>{company.subtitle}</Text>
            <View style={styles.headerRule} />
            <View style={styles.isoBar}>
              <Text style={styles.isoText}>{company.isoMention}</Text>
            </View>
          </View>
        </View>

        <View style={styles.infoBlock}>
          <View style={styles.infoLine}>
            <Text style={styles.infoLabel}>Réf. :</Text>
            <Text style={styles.infoValue}>{invoice.reference || '—'}</Text>
          </View>
          <View style={styles.infoLine}>
            <Text style={styles.infoLabel}>Date :</Text>
            <Text style={styles.infoValue}>{shortDate}</Text>
          </View>
          <View style={styles.infoLine}>
            <Text style={styles.infoLabel}>Client:</Text>
            <Text style={styles.infoValue}>{client}</Text>
          </View>
          <View style={styles.infoLine}>
            <Text style={styles.infoLabel}>Objet:</Text>
            <Text style={styles.infoValue}>{invoice.objectLabel || '—'}</Text>
          </View>
        </View>

        <View style={styles.titleBox}>
          <Text style={styles.titleText}>
            {label} : {invoice.number}
          </Text>
        </View>

        <View style={styles.table}>
          {/* `fixed` : l'en-tête est re-rendu en haut de chaque page. */}
          <View fixed>
            <View style={styles.tableHeaderRow}>
              <Text style={[styles.cell, styles.cellNumber, styles.headerCell]}>N°</Text>
              <Text style={[styles.cell, styles.cellDesignation, styles.headerCell]}>
                DESIGNATION
              </Text>
              <Text style={[styles.cell, styles.cellPrice, styles.headerCell]}>
                P.U. HT
              </Text>
              <Text style={[styles.cell, styles.cellQuantity, styles.headerCell]}>
                QTE
              </Text>
              <Text style={[styles.cell, styles.cellLast, styles.cellTotal, styles.headerCell]}>
                MONTANT TOTAL HT
              </Text>
            </View>
          </View>

          {invoice.lines.slice(0, lastLineIndex).map(renderLine)}

          {/* Dernière ligne solidaire de la ligne TOTAL HT : le total ne peut
              pas se retrouver seul en haut d'une page de continuation. */}
          <View wrap={false}>
            {lastLineIndex >= 0
              ? renderLine(invoice.lines[lastLineIndex], lastLineIndex)
              : null}

            {/* Sans TVA ni remise, le modèle GCFI reste un total HT unique.
                Dès qu'une remise ou une TVA existe, le détail est imprimé
                pour ne jamais présenter un montant net comme un total HT. */}
            {!hasAdjustments ? (
              <View style={styles.totalRow}>
                <View style={styles.totalLabelCell}>
                  <Text style={styles.totalLabel}>TOTAL HT</Text>
                </View>
                <View style={styles.totalValueCell}>
                  <Text style={styles.totalValue}>{amount(tax.taxable)}</Text>
                </View>
              </View>
            ) : (
              <>
                <View style={styles.totalRow}>
                  <View style={styles.totalLabelCell}>
                    <Text style={styles.totalLabel}>Sous-total</Text>
                  </View>
                  <View style={styles.totalValueCell}>
                    <Text style={styles.totalValue}>{amount(invoice.subtotal)}</Text>
                  </View>
                </View>

                {invoice.discount > 0 ? (
                  <View style={styles.totalRowBordered}>
                    <View style={styles.totalLabelCell}>
                      <Text style={styles.totalLabel}>Remise</Text>
                    </View>
                    <View style={styles.totalValueCell}>
                      <Text style={styles.totalValue}>
                        - {amount(invoice.discount)}
                      </Text>
                    </View>
                  </View>
                ) : null}

                {tax.showsVat ? (
                  <View style={styles.totalRowBordered}>
                    <View style={styles.totalLabelCell}>
                      <Text style={styles.totalLabel}>{vatLabel}</Text>
                    </View>
                    <View style={styles.totalValueCell}>
                      <Text style={styles.totalValue}>{amount(tax.vatAmount)}</Text>
                    </View>
                  </View>
                ) : null}

                <View style={styles.totalRowBordered}>
                  <View style={styles.totalLabelCell}>
                    <Text style={styles.totalLabel}>
                      {tax.showsVat ? 'TOTAL TTC' : 'TOTAL GÉNÉRAL'}
                    </Text>
                  </View>
                  <View style={styles.totalValueCell}>
                    <Text style={styles.totalValue}>{amount(tax.total)}</Text>
                  </View>
                </View>
              </>
            )}
          </View>
        </View>

        <Text style={styles.words}>
          Arrêté la présente facture à la somme de :{' '}
          <Text style={styles.wordsAmount}>{amountInWords}</Text>
        </Text>

        {invoice.notes ? (
          <View style={styles.notesBlock}>
            <Text style={styles.notesLabel}>NB : </Text>
            <Text style={styles.notesText}>- {invoice.notes}</Text>
          </View>
        ) : null}

        <Text style={styles.paymentTitle}>Conditions et modalités de paiement</Text>
        <View style={styles.paymentTable}>
          <View style={styles.paymentRow}>
            <Text style={styles.paymentCellLeft}>SECRETARIAT</Text>
            <Text style={styles.paymentCellRight}>GCFI Telecom</Text>
          </View>
          <View style={styles.paymentRowLast}>
            <Text style={[styles.paymentCellLeft, styles.cellLast]}>{paymentMethod}</Text>
            <Text style={styles.paymentCellRight}>{paymentDetails}</Text>
          </View>
        </View>

        <View style={styles.signature}>
          <View style={styles.signatureBlock}>
            <Text style={styles.signaturePlace}>Fait à Bangui, le {shortDate}</Text>
            <Text style={styles.signatureRole}>Directeur Général</Text>


            <Text style={styles.directorName}>{company.directorName}</Text>
          </View>
        </View>

        <Text style={styles.thanks}>{company.thanks}</Text>

        <View style={styles.footer} fixed>
          <View style={styles.footerInner}>
            <View style={styles.footerLeft}>
            <Text style={styles.footerStrong}>{company.name}</Text>
            <Text style={styles.footerText}>{company.legalMentions}</Text>
          </View>
          <View style={styles.footerRight}>
            <Text style={styles.footerText}>
              {company.bankCode} {company.bankName} — {company.bankAccount}
            </Text>
            <Text style={styles.footerText}>Tél. : {company.phone}</Text>
            <Text style={styles.footerText}>Email : {company.email}</Text>
            <Text style={styles.footerText}>
              N° RCCM : {company.rccm} / NIF : {company.nif}
            </Text>
          </View>
          </View>
        </View>
    </Page>
  )
}

/** Document autonome d'une facture (téléchargement ou impression unitaire). */
export default function InvoicePDF({ invoice }: Props) {
  const label = documentLabel(invoice)

  return (
    <Document
      title={`${label} ${invoice.number}`}
      author={company.name}
      subject={`${label} ${invoice.number}`}
    >
      <InvoicePage invoice={invoice} />
    </Document>
  )
}
