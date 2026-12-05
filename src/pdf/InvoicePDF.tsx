import { Document, Image, Page, StyleSheet, Text, View } from '@react-pdf/renderer'
import { company, numberToFrenchWords } from '../config/company'
import type { Invoice } from '../db/db'
import { formatDate } from '../lib/format'
import { statusLabel } from '../lib/invoiceStatus'

type Props = {
  invoice: Invoice
}

const BRAND_RED = '#C8102E'
const BRAND_BLACK = '#0A0A0A'
const BRAND_GRAY = '#F5F5F5'

/** Montant formaté avec des espaces simples (pas d'espace fine insécable en PDF). */
function money(value: number): string {
  const rounded = Math.round(value * 100) / 100
  const [integer, decimals] = rounded.toString().split('.')
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
  return `${grouped}${decimals ? `,${decimals}` : ''} FCFA`
}

const styles = StyleSheet.create({
  page: {
    paddingTop: 28,
    paddingHorizontal: 32,
    paddingBottom: 70,
    fontFamily: 'Helvetica',
    fontSize: 9,
    color: BRAND_BLACK,
    backgroundColor: '#FFFFFF',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  company: {
    flexDirection: 'row',
    maxWidth: '72%',
  },
  logo: {
    width: 44,
    height: 44,
    marginRight: 10,
  },
  companyText: {
    flexDirection: 'column',
  },
  companyName: {
    fontSize: 14,
    fontWeight: 'bold',
    color: BRAND_RED,
    marginBottom: 3,
  },
  companyLine: {
    fontSize: 8,
    color: '#444444',
    marginBottom: 1,
  },
  documentTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    letterSpacing: 2,
    color: BRAND_BLACK,
  },
  banner: {
    marginTop: 16,
    paddingVertical: 8,
    paddingHorizontal: 12,
    backgroundColor: BRAND_RED,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  bannerStrong: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: 'bold',
    letterSpacing: 1,
  },
  bannerText: {
    color: '#FFFFFF',
    fontSize: 10,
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
    textTransform: 'uppercase',
    letterSpacing: 0.5,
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
  totalsContainer: {
    marginTop: 14,
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  totalsBox: {
    width: '48%',
    borderWidth: 1,
    borderColor: '#E5E5E5',
    padding: 10,
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 4,
    fontSize: 9,
  },
  grandTotalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 6,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: BRAND_RED,
  },
  grandTotalLabel: {
    fontSize: 11,
    fontWeight: 'bold',
    color: BRAND_BLACK,
  },
  grandTotalValue: {
    fontSize: 14,
    fontWeight: 'bold',
    color: BRAND_RED,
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
  footer: {
    position: 'absolute',
    bottom: 24,
    left: 32,
    right: 32,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: '#E5E5E5',
  },
  footerText: {
    fontSize: 7,
    color: '#777777',
    marginBottom: 2,
  },
})

export default function InvoicePDF({ invoice }: Props) {
  const logoUrl = new URL(
    `${import.meta.env.BASE_URL}logo.svg`,
    window.location.href,
  ).href

  const client = invoice.clientSnapshot
  const amountInWords = `${numberToFrenchWords(Math.round(invoice.total))} francs CFA`

  return (
    <Document
      title={`Facture ${invoice.number}`}
      author={company.name}
      subject={`Facture ${invoice.number}`}
    >
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <View style={styles.company}>
            <Image src={logoUrl} style={styles.logo} />
            <View style={styles.companyText}>
              <Text style={styles.companyName}>{company.name}</Text>
              <Text style={styles.companyLine}>{company.address}</Text>
              <Text style={styles.companyLine}>Tél. : {company.phone}</Text>
              <Text style={styles.companyLine}>{company.email}</Text>
              <Text style={styles.companyLine}>{company.nif}</Text>
              <Text style={styles.companyLine}>{company.rccm}</Text>
            </View>
          </View>
          <Text style={styles.documentTitle}>FACTURE</Text>
        </View>

        <View style={styles.banner}>
          <Text style={styles.bannerStrong}>{invoice.number}</Text>
          <Text style={styles.bannerText}>
            {formatDate(invoice.date)}
            {invoice.dueDate ? ` — échéance ${formatDate(invoice.dueDate)}` : ''}
          </Text>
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

        <View style={styles.table}>
          <View style={styles.tableHeader}>
            <Text style={[styles.cellDescription, styles.headerCell]}>
              Description
            </Text>
            <Text style={[styles.cellQty, styles.headerCell]}>Qté</Text>
            <Text style={[styles.cellPrice, styles.headerCell]}>P.U.</Text>
            <Text style={[styles.cellTotal, styles.headerCell]}>Total</Text>
          </View>

          {invoice.lines.map((line, index) => (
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
          ))}
        </View>

        <View style={styles.totalsContainer}>
          <View style={styles.totalsBox}>
            <View style={styles.totalRow}>
              <Text>Sous-total</Text>
              <Text>{money(invoice.subtotal)}</Text>
            </View>
            <View style={styles.totalRow}>
              <Text>Remise</Text>
              <Text>{money(invoice.discount)}</Text>
            </View>
            <View style={styles.totalRow}>
              <Text>TVA ({invoice.vatRate} %)</Text>
              <Text>{money(invoice.vatAmount)}</Text>
            </View>
            <View style={styles.grandTotalRow}>
              <Text style={styles.grandTotalLabel}>Total général</Text>
              <Text style={styles.grandTotalValue}>{money(invoice.total)}</Text>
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
          <Text style={styles.footerText}>{company.legalMentions}</Text>
          <Text style={styles.footerText}>{company.thanks}</Text>
        </View>
      </Page>
    </Document>
  )
}
