import { Document } from '@react-pdf/renderer'
import { company } from '../config/company'
import type { Invoice } from '../db/db'
import { InvoicePage } from './InvoicePDF'

type Props = {
  invoices: Invoice[]
}

/**
 * PDF combiné : une page par facture, dans l'ordre reçu.
 * Chaque `InvoicePage` porte son propre filigrane et son pied de page.
 */
export default function InvoicesPDF({ invoices }: Props) {
  return (
    <Document
      title="Factures GCFI"
      author={company.name}
      subject={`${invoices.length} facture(s) GCFI`}
    >
      {invoices.map((invoice) => (
        <InvoicePage key={invoice.id ?? invoice.number} invoice={invoice} />
      ))}
    </Document>
  )
}
