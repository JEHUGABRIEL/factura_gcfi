import type { InvoiceStatus } from '../db/db'
import type { UserRole } from './roles'

type Role = UserRole | null | undefined

/**
 * Transitions autorisées par le menu manuel de statut.
 *
 * `sent` n'y figure jamais : il est posé par le flux d'envoi (Edge Functions
 * `send-invoice-email` / `mark-invoice-sent`, en service_role), après
 * approbation. Un brouillon ne peut donc pas devenir « Envoyée »
 * directement : il passe par `pending_approval`, puis `approved`
 * (ticket 73.G).
 *
 * Une secrétaire peut terminer un brouillon et le soumettre pour envoi.
 * Tout le reste (approuver, rejeter, annuler, marquer payée…) est une
 * décision d'administrateur.
 */
export function canTransitionStatus(
  from: InvoiceStatus,
  to: InvoiceStatus,
  role: Role,
): boolean {
  if (from === to) return true
  if (to === 'sent' || to === 'cancelled') return false
  if (role === 'admin' || role === 'superadmin') {
    if (to === 'ready') return from === 'draft' || from === 'rejected'
    if (to === 'pending_approval') return from === 'ready'
    if (to === 'approved' || to === 'rejected') return from === 'pending_approval'
    if (to === 'partial' || to === 'paid') return ['sent', 'partial', 'paid'].includes(from)
    return true
  }
  if (role === 'secretary') {
    return ((from === 'draft' || from === 'rejected') && to === 'ready') || (from === 'ready' && to === 'pending_approval')
  }
  return false
}
