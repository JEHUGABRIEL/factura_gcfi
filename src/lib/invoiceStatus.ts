export const INVOICE_STATUSES = [
  { value: 'draft', label: 'Brouillon' },
  { value: 'sent', label: 'Envoyée' },
  { value: 'paid', label: 'Payée' },
  { value: 'partial', label: 'Partielle' },
  { value: 'cancelled', label: 'Annulée' },
  { value: 'converted', label: 'Convertie' },
] as const

export type InvoiceStatusValue = (typeof INVOICE_STATUSES)[number]['value']

export function statusLabel(status: InvoiceStatusValue): string {
  return (
    INVOICE_STATUSES.find((item) => item.value === status)?.label ?? status
  )
}

export const STATUS_BADGE_CLASS: Record<InvoiceStatusValue, string> = {
  draft: 'bg-gray-200 text-brand-black',
  sent: 'bg-blue-100 text-blue-800',
  paid: 'bg-green-100 text-green-800',
  partial: 'bg-amber-100 text-amber-800',
  cancelled: 'bg-red-100 text-brand-red',
  converted: 'bg-gray-300 text-brand-black',
}
