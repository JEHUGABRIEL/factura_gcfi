import { Document, Image, Page, StyleSheet, Text, View } from '@react-pdf/renderer'
import { company, numberToFrenchWords } from '../config/company'
import type { Invoice, InvoiceLine } from '../db/db'
import { formatDate } from '../lib/format'
import { statusLabel } from '../lib/invoiceStatus'

type Props = {
  invoice: Invoice
}

const BRAND_RED = '#C8102E'
const BRAND_BLACK = '#0A0A0A'
const BRAND_GRAY = '#F5F5F5'

/**
 * Séparateur de milliers des montants PDF.
 * L'espace fine insécable U+202F utilisée à l'écran n'est pas représentable :
 * react-pdf normalise U+202F et U+00A0 en espace simple avant la mise en page,
 * quelle que soit la police (vérifié avec Inter embarquée : même résultat).
 * On garde donc une espace simple, et le montant est rendu dans un seul <Text>
 * pour qu'il ne puisse pas être coupé.
 */
const THOUSANDS_SEPARATOR = ' '

/**
 * Montant PDF : groupes de trois chiffres, sans décimale ni virgule, suffixe FCFA.
 * Exemple : 12 500 FCFA.
 */
function money(value: number): string {
  const rounded = Math.round(value)
  const grouped = Math.abs(rounded)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, THOUSANDS_SEPARATOR)
  return `${rounded < 0 ? '-' : ''}${grouped}${THOUSANDS_SEPARATOR}FCFA`
}

/** Taux de TVA lisible : 19 -> « 19 », 19.5 -> « 19,5 ». */
function rateLabel(rate: number): string {
  return String(Number(rate.toFixed(2))).replace('.', ',')
}

/** Pastille de statut du PDF : couleurs de la charte et de l'interface. */
const STATUS_PILL: Record<
  Invoice['status'],
  { backgroundColor: string; color: string }
> = {
  draft: { backgroundColor: '#E5E5E5', color: BRAND_BLACK },
  sent: { backgroundColor: '#FFEDD5', color: '#9A3412' },
  paid: { backgroundColor: '#DCFCE7', color: '#166534' },
  partial: { backgroundColor: '#FEF3C7', color: '#92400E' },
  cancelled: { backgroundColor: '#FEE2E2', color: BRAND_RED },
}

const styles = StyleSheet.create({
  page: {
    paddingTop: 28,
    paddingHorizontal: 32,
    // Le pied de page porte les mentions légales complètes (plusieurs lignes) :
    // la marge basse réserve la place nécessaire pour ne jamais les chevaucher.
    paddingBottom: 88,
    fontFamily: 'Helvetica',
    fontSize: 9,
    color: BRAND_BLACK,
    backgroundColor: '#FFFFFF',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  logo: {
    width: 80,
    height: 80,
  },
  companyText: {
    flex: 1,
    flexDirection: 'column',
    marginLeft: 14,
  },
  companyName: {
    fontSize: 16,
    fontWeight: 'bold',
    color: BRAND_BLACK,
    marginBottom: 4,
  },
  companyLine: {
    fontSize: 8,
    color: '#333333',
    marginBottom: 1,
  },
  headerBar: {
    height: 4,
    marginTop: 12,
    backgroundColor: BRAND_RED,
  },
  isoMention: {
    fontSize: 6.5,
    color: '#555555',
    marginTop: 3,
    textAlign: 'right',
  },
  issueRow: {
    marginTop: 10,
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  issueBlock: {
    alignItems: 'flex-end',
  },
  documentTitle: {
    fontSize: 8,
    color: '#888888',
    marginBottom: 2,
  },
  issueNumber: {
    fontSize: 16,
    fontWeight: 'bold',
    color: BRAND_BLACK,
  },
  issueDate: {
    fontSize: 9,
    color: '#333333',
    marginTop: 2,
    marginBottom: 5,
  },
  statusPill: {
    paddingVertical: 2,
    paddingHorizontal: 6,
    borderRadius: 3,
    fontSize: 8,
    fontWeight: 'bold',
  },
  metaRow: {
    marginTop: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  clientBox: {
    width: '58%',
    borderWidth: 1,
    borderColor: '#E5E5E5',
    padding: 10,
  },
  infoBox: {
    width: '38%',
    borderWidth: 1,
    borderColor: '#E5E5E5',
    padding: 10,
  },
  sectionTitle: {
    fontSize: 7,
    textTransform: 'uppercase',
    letterSpacing: 1,
    color: '#888888',
    marginBottom: 4,
  },
  clientName: {
    fontSize: 11,
    fontWeight: 'bold',
    marginBottom: 2,
  },
  line: {
    fontSize: 9,
    color: BRAND_BLACK,
    marginBottom: 2,
  },
  table: {
    marginTop: 18,
  },
  tableHeader: {
    flexDirection: 'row',
    backgroundColor: BRAND_BLACK,
    paddingVertical: 5,
    paddingHorizontal: 6,
  },
  headerCell: {
    color: '#FFFFFF',
    fontSize: 8,
    fontWeight: 'bold',
    // Pas de `textTransform` ni de `letterSpacing` ici : react-pdf dessine
    // alors chaque glyphe séparément, ce qui produit des en-têtes relus en
    // double par certains lecteurs (« DESCRIPTIONDESCRIPTION »). Les
    // libellés sont écrits en majuscules directement dans le JSX.
  },
  tableRow: {
    flexDirection: 'row',
    paddingVertical: 5,
    paddingHorizontal: 6,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#EDEDED',
  },
  tableRowAlt: {
    backgroundColor: BRAND_GRAY,
  },
  cellDescription: {
    width: '52%',
    paddingRight: 6,
  },
  cellQty: {
    width: '12%',
    textAlign: 'right',
  },
  cellPrice: {
    width: '18%',
    textAlign: 'right',
  },
  cellTotal: {
    width: '18%',
    textAlign: 'right',
  },
  totalsRow: {
    marginTop: 14,
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  // Colonne de gauche volontairement vide : le bloc totaux reste isolé du tableau.
  totalsSpacer: {
    flexGrow: 1,
  },
  totalsBox: {
    width: '40%',
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: '#E5E5E5',
    backgroundColor: '#FFFFFF',
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 5,
  },
  totalLabel: {
    fontSize: 9,
    color: '#444444',
  },
  totalValue: {
    fontSize: 9,
    fontWeight: 'bold',
    color: BRAND_BLACK,
  },
  discountValue: {
    fontSize: 9,
    fontWeight: 'bold',
    color: BRAND_RED,
  },
  totalsSeparator: {
    marginTop: 4,
    marginBottom: 6,
    borderTopWidth: 1,
    borderTopColor: BRAND_BLACK,
  },
  grandTotalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#FBE9EC',
    paddingVertical: 7,
    paddingHorizontal: 8,
  },
  grandTotalLabel: {
    fontSize: 9,
    fontWeight: 'bold',
    color: BRAND_BLACK,
  },
  grandTotalValue: {
    // 13 pt : assez gros pour dominer le bloc, assez compact pour ne jamais
    // coller au libellé sur les montants à sept chiffres (1 000 000 FCFA).
    fontSize: 13,
    fontWeight: 'bold',
    color: BRAND_RED,
    flexShrink: 0,
  },
  wordsBox: {
    marginTop: 12,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#E5E5E5',
  },
  wordsText: {
    fontSize: 9,
    fontStyle: 'italic',
    color: BRAND_BLACK,
  },
  notesBox: {
    marginTop: 12,
  },
  paymentBox: {
    marginTop: 12,
    borderWidth: 1,
    borderColor: '#E5E5E5',
    padding: 10,
  },
  paymentLine: {
    fontSize: 9,
    color: BRAND_BLACK,
    marginBottom: 2,
  },
  paymentLabel: {
    fontSize: 8,
    color: '#666666',
  },
  footer: {
    position: 'absolute',
    bottom: 18,
    left: 32,
    right: 32,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: '#E5E5E5',
  },
  footerThanks: {
    fontSize: 8,
    color: BRAND_BLACK,
    marginBottom: 3,
  },
  footerLegal: {
    fontSize: 6.5,
    color: '#777777',
    marginBottom: 1,
  },
})

export default function InvoicePDF({ invoice }: Props) {
  const logoUrl = new URL(
    `${import.meta.env.BASE_URL}logo.svg`,
    window.location.href,
  ).href

  const client = invoice.clientSnapshot
  const amountInWords = `${numberToFrenchWords(Math.round(invoice.total))} Francs CFA`
  const lastLineIndex = invoice.lines.length - 1
  const documentTitle = invoice.documentType === 'proforma' ? 'PROFORMA' : 'FACTURE'

  function renderLine(line: InvoiceLine, index: number) {
    return (
      <View
        key={`${line.description}-${index}`}
        style={
          index % 2 === 1
            ? [styles.tableRow, styles.tableRowAlt]
            : styles.tableRow
        }
        wrap={false}
      >
        <Text style={styles.cellDescription}>{line.description}</Text>
        <Text style={styles.cellQty}>{line.quantity}</Text>
        <Text style={styles.cellPrice}>{money(line.unitPrice)}</Text>
        <Text style={styles.cellTotal}>{money(line.total)}</Text>
      </View>
    )
  }

  return (
    <Document
      title={`${documentTitle} ${invoice.number}`}
      author={company.name}
      subject={`${documentTitle} ${invoice.number}`}
    >
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <Image src={logoUrl} style={styles.logo} />
          <View style={styles.companyText}>
            <Text style={styles.companyName}>{company.name}</Text>
            <Text style={styles.companyLine}>{company.subtitle}</Text>
            <Text style={styles.companyLine}>{company.address}</Text>
            <Text style={styles.companyLine}>Tél. : {company.phone}</Text>
            <Text style={styles.companyLine}>{company.email}</Text>
            <Text style={styles.companyLine}>NIF : {company.nif}</Text>
            <Text style={styles.companyLine}>RCCM : {company.rccm}</Text>
          </View>
        </View>

        <View style={styles.headerBar} />
        <Text style={styles.isoMention}>{company.isoMention}</Text>

        <View style={styles.issueRow}>
          <View style={styles.issueBlock}>
            <Text style={styles.documentTitle}>{documentTitle}</Text>
            <Text style={styles.issueNumber}>{invoice.number}</Text>
            <Text style={styles.issueDate}>{formatDate(invoice.date)}</Text>
            <Text style={[styles.statusPill, STATUS_PILL[invoice.status]]}>
              {statusLabel(invoice.status)}
            </Text>
          </View>
        </View>

        <View style={styles.metaRow}>
          <View style={styles.clientBox}>
            <Text style={styles.sectionTitle}>Facturé à</Text>
            <Text style={styles.clientName}>{client.name}</Text>
            {client.address ? (
              <Text style={styles.line}>{client.address}</Text>
            ) : null}
            {client.phone ? (
              <Text style={styles.line}>Tél. : {client.phone}</Text>
            ) : null}
            {client.email ? (
              <Text style={styles.line}>{client.email}</Text>
            ) : null}
            {client.nif ? (
              <Text style={styles.line}>NIF : {client.nif}</Text>
            ) : null}
          </View>

          <View style={styles.infoBox}>
            <Text style={styles.sectionTitle}>Informations</Text>
            <Text style={styles.line}>Statut : {statusLabel(invoice.status)}</Text>
            <Text style={styles.line}>Émise le : {formatDate(invoice.date)}</Text>
            <Text style={styles.line}>
              Échéance : {invoice.dueDate ? formatDate(invoice.dueDate) : '—'}
            </Text>
          </View>
        </View>

        <View style={styles.paymentBox}>
          <Text style={styles.sectionTitle}>Conditions de paiement</Text>
          <Text style={styles.paymentLine}>
            <Text style={styles.paymentLabel}>Mode de paiement : </Text>
            {company.defaultPaymentMethod}
          </Text>
          <Text style={styles.paymentLine}>
            <Text style={styles.paymentLabel}>Détails du paiement : </Text>
            {company.defaultPaymentDetails}
          </Text>
          <Text style={styles.paymentLine}>
            <Text style={styles.paymentLabel}>Compte bancaire : </Text>
            {company.bankName} — {company.bankAccount}
          </Text>
          <Text style={styles.paymentLine}>
            <Text style={styles.paymentLabel}>Délai de paiement : </Text>
            {company.paymentTerms}
          </Text>
          <Text style={styles.paymentLine}>
            <Text style={styles.paymentLabel}>Pénalité de retard : </Text>
            {company.latePenalty}
          </Text>
        </View>

        <View style={styles.table}>
          {/* `fixed` : react-pdf re-rend cet en-tête sur chaque page, pour
              qu'une facture de plus d'une page garde ses colonnes titrées. */}
          <View fixed>
            <View style={styles.tableHeader}>
              <Text style={[styles.cellDescription, styles.headerCell]}>
                DESCRIPTION
              </Text>
              <Text style={[styles.cellQty, styles.headerCell]}>QTÉ</Text>
              <Text style={[styles.cellPrice, styles.headerCell]}>P.U.</Text>
              <Text style={[styles.cellTotal, styles.headerCell]}>TOTAL</Text>
            </View>
          </View>

          {invoice.lines.slice(0, lastLineIndex).map(renderLine)}

          {/* Dernière ligne solidaire du bloc totaux : si celui-ci ne tient
              pas en bas de page, la dernière ligne descend avec lui au lieu
              de laisser les totaux seuls sur la page de continuation. */}
          <View wrap={false}>
            {lastLineIndex >= 0
              ? renderLine(invoice.lines[lastLineIndex], lastLineIndex)
              : null}

            <View style={styles.totalsRow}>
              <View style={styles.totalsSpacer} />
              <View style={styles.totalsBox}>
                <View style={styles.totalRow}>
                  <Text style={styles.totalLabel}>Sous-total</Text>
                  <Text style={styles.totalValue}>{money(invoice.subtotal)}</Text>
                </View>

                <View style={styles.totalRow}>
                  <Text style={styles.totalLabel}>Remise</Text>
                  {invoice.discount > 0 ? (
                    <Text style={styles.discountValue}>
                      - {money(invoice.discount)}
                    </Text>
                  ) : (
                    <Text style={styles.totalValue}>—</Text>
                  )}
                </View>

                <View style={styles.totalRow}>
                  <Text style={styles.totalLabel}>
                    TVA ({rateLabel(invoice.vatRate ?? 0)} %)
                  </Text>
                  <Text style={styles.totalValue}>{money(invoice.vatAmount)}</Text>
                </View>

                <View style={styles.totalsSeparator} />

                <View style={styles.grandTotalRow}>
                  <Text style={styles.grandTotalLabel}>TOTAL GÉNÉRAL</Text>
                  <Text style={styles.grandTotalValue}>{money(invoice.total)}</Text>
                </View>
              </View>
            </View>
          </View>
        </View>

        <View style={styles.wordsBox}>
          <Text style={styles.sectionTitle}>Montant en toutes lettres</Text>
          <Text style={styles.wordsText}>{amountInWords}</Text>
        </View>

        {invoice.notes ? (
          <View style={styles.notesBox}>
            <Text style={styles.sectionTitle}>Notes</Text>
            <Text style={styles.line}>{invoice.notes}</Text>
          </View>
        ) : null}

        <View style={styles.footer} fixed>
          <Text style={styles.footerThanks}>{company.thanks}</Text>
          <Text style={styles.footerLegal}>{company.legalMentions}</Text>
          <Text style={styles.footerLegal}>
            {company.bankCode} {company.bankName} — {company.bankAccount}
          </Text>
        </View>
      </Page>
    </Document>
  )
}
