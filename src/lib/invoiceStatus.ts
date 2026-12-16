import type { Invoice } from '../db/db'

/** Statuts proposés au changement manuel de statut (menu de la fiche). */
export const INVOICE_STATUSES = [
  { value: 'draft', label: 'Brouillon' },
  { value: 'sent', label: 'Envoyée' },
  { value: 'paid', label: 'Payée' },
  { value: 'partial', label: 'Partielle' },
  { value: 'cancelled', label: 'Annulée' },
  { value: 'converted', label: 'Convertie' },
] as const

/**
 * Statuts du circuit de validation (ticket 73). Ils sont volontairement
 * absents de `INVOICE_STATUSES` : ils sont posés par les actions dédiées
 * (soumettre, approuver, rejeter), jamais choisis à la main dans le menu de
 * statut, qui contournerait l'approbation.
 */
export const WORKFLOW_STATUSES = [
  { value: 'ready', label: 'Prêt à imprimer' },
  { value: 'pending_approval', label: 'En attente d’approbation' },
  { value: 'approved', label: 'Approuvée' },
  { value: 'rejected', label: 'Rejetée' },
] as const

export type InvoiceStatusValue = (typeof INVOICE_STATUSES)[number]['value']
export type WorkflowStatusValue = (typeof WORKFLOW_STATUSES)[number]['value']

const ALL_STATUSES: { value: Invoice['status']; label: string }[] = [
  ...INVOICE_STATUSES,
  ...WORKFLOW_STATUSES,
]

export function statusLabel(status: Invoice['status']): string {
  return ALL_STATUSES.find((item) => item.value === status)?.label ?? status
}

export const STATUS_BADGE_CLASS: Record<Invoice['status'], string> = {
  draft: 'bg-gray-200 text-brand-black',
  ready: 'bg-teal-100 text-teal-800',
  sent: 'bg-blue-100 text-blue-800',
  paid: 'bg-green-100 text-green-800',
  partial: 'bg-amber-100 text-amber-800',
  cancelled: 'bg-red-100 text-brand-red',
  converted: 'bg-gray-300 text-brand-black',
  pending_approval: 'bg-violet-100 text-violet-800',
  approved: 'bg-emerald-100 text-emerald-800',
  rejected: 'bg-red-100 text-red-800',
}

export { needsSignedPdf } from '../../supabase/functions/_shared/signed-status.ts'
